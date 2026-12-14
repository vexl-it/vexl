import {type SqlClient} from '@effect/sql'
import {Queue, Worker} from 'bullmq'
import {type Context, Effect, Layer, Runtime} from 'effect'
import {RedisNamespacePrefixConfig} from './commonConfigs'
import {RedisConnectionService} from './RedisConnection'
import {tryWithPostgresLock} from './withPostgresLock'

/**
 * Creates a layer that runs `task` on a BullMQ repeatable job (job
 * scheduler), either every `intervalMs` milliseconds or on a `cronPattern`
 * (standard cron expression, evaluated in the server timezone — UTC in our
 * deployments). The schedule lives in Redis, so it fires even across service
 * restarts. A PostgreSQL advisory lock skips overlapping runs. Task errors
 * are logged and never crash the layer.
 *
 * Note: an `intervalMs` schedule fires its first tick immediately when the
 * scheduler is first created; a `cronPattern` schedule waits for the next
 * matching time.
 *
 * `queueName` must be dedicated to this single task: BullMQ workers consume
 * every job in a queue regardless of job name, so two repeating tasks sharing
 * a queue would steal each other's ticks.
 */
export const makeRepeatingTaskLayer = <E1, R1, E2, R2>({
  queueName,
  jobName,
  intervalMs,
  cronPattern,
  task,
}: {
  queueName: string
  jobName: string
  task: Effect.Effect<void, E2, R2>
} & (
  | {
      intervalMs: Effect.Effect<number, E1, R1>
      cronPattern?: undefined
    }
  | {
      intervalMs?: undefined
      cronPattern: Effect.Effect<string, E1, R1>
    }
)): Layer.Layer<
  never,
  never,
  R1 | R2 | RedisConnectionService | SqlClient.SqlClient
> => {
  const taskWithLock = Effect.contextWithEffect(
    (context: Context.Context<R2>) =>
      task.pipe(
        // Keep task writes that must commit before enqueueing outside the lock transaction.
        Effect.mapInputContext<never, R2>(() => context),
        tryWithPostgresLock(`repeating-task:${queueName}`)
      )
  ).pipe(
    Effect.catchTag('PostgresLockBusy', () =>
      Effect.logInfo(
        `Skipping repeating task ${jobName} because another worker holds the lock`
      )
    ),
    Effect.catchAll((e) =>
      Effect.logError(`Repeating task ${jobName} failed`, e)
    ),
    // Defects (thrown exceptions, Effect.die) are not covered by the typed
    // catches above. Without this they would reject into BullMQ's processor
    // and vanish as a removed failed job — log them and let the scheduler
    // fire the next tick.
    Effect.catchAllDefect((defect) =>
      Effect.logError(`Repeating task ${jobName} died with a defect`, defect)
    ),
    Effect.withSpan(`RepeatingTask/${jobName}`)
  )

  return Layer.scopedDiscard(
    Effect.gen(function* (_) {
      const redisConnection = yield* _(RedisConnectionService)
      const prefix = yield* _(RedisNamespacePrefixConfig)
      const repeatOptions =
        intervalMs !== undefined
          ? {every: yield* _(intervalMs)}
          : {pattern: yield* _(cronPattern)}

      const queue = yield* _(
        Effect.acquireRelease(
          Effect.try({
            try: () =>
              new Queue(queueName, {
                connection: redisConnection,
                prefix,
                defaultJobOptions: {
                  removeOnComplete: true,
                  removeOnFail: true,
                },
              }),
            catch: (e) => e,
          }),
          (queue) =>
            Effect.promise(async () => {
              await queue.close()
            })
        )
      )

      yield* _(
        Effect.tryPromise({
          try: async () =>
            await queue.upsertJobScheduler(jobName, repeatOptions, {
              name: jobName,
              data: {},
              opts: {removeOnComplete: true, removeOnFail: true},
            }),
          catch: (e) => e,
        })
      )

      // The worker callback runs each tick's task through the captured
      // runtime. This keeps the layer build finite — it completes once the
      // worker is registered — instead of blocking on an infinite stream,
      // which would stall every layer depending on this one (e.g. the HTTP
      // server never binding its port).
      const runtime = yield* _(Effect.runtime<R2 | SqlClient.SqlClient>())

      yield* _(
        Effect.acquireRelease(
          Effect.try({
            try: () => {
              const worker = new Worker(
                queueName,
                async () => {
                  await Runtime.runPromise(runtime)(taskWithLock)
                },
                {
                  connection: redisConnection,
                  prefix,
                  concurrency: 1,
                }
              )
              // BullMQ emits 'error' for connection-level problems. An
              // EventEmitter 'error' event with no listener crashes the
              // process, so a Redis blip must be logged, not fatal.
              worker.on('error', (error) => {
                Runtime.runSync(runtime)(
                  Effect.logError(
                    `Worker for repeating task ${jobName} emitted an error`,
                    error
                  )
                )
              })
              return worker
            },
            catch: (e) => e,
          }),
          (worker) =>
            Effect.promise(async () => {
              await worker.close()
            })
        )
      )
    }).pipe(
      // Setup failures (Redis connection, config, Queue/Worker creation,
      // upsertJobScheduler) must not be swallowed: doing so would leave the
      // task permanently disabled while the service still reports healthy.
      // Log for context, then die so the layer build fails and the process
      // crashes/restarts under supervision. Per-tick task failures are
      // handled separately in `taskWithLock` above and stay non-fatal by
      // design.
      Effect.tapError((e) =>
        Effect.logError(`Failed to start repeating task ${jobName}`, e)
      ),
      Effect.orDie
    )
  )
}
