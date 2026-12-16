import {waitForRedisConnection} from '@vexl-next/server-utils/src/RedisConnection/waitForRedisConnection'
import {Config, Effect, Option, Schema} from 'effect'
import Redis from 'ioredis'

export class RedisError extends Schema.TaggedError<RedisError>('RedisError')(
  'RedisError',
  {
    cause: Schema.Unknown,
  }
) {}

// Redis is optional: without REDIS_URL every cache call is a no-op miss.
const redisUrlConfig = Config.option(Config.string('REDIS_URL'))

const cacheTimeoutMs = 1000

const client: Option.Option<Redis> = Effect.runSync(redisUrlConfig).pipe(
  Option.map(
    (url) =>
      new Redis(url, {
        // Replaying a timed-out fill can restore an invalidated redirect.
        enableOfflineQueue: false,
        autoResendUnfulfilledCommands: false,
        maxRetriesPerRequest: 1,
        commandTimeout: cacheTimeoutMs,
      })
  )
)

const withClient = <A>(
  onMissing: A,
  run: (redis: Redis) => Promise<A>
): Effect.Effect<A, RedisError> =>
  Option.match(client, {
    onNone: () => Effect.succeed(onMissing),
    onSome: (redis) =>
      waitForRedisConnection(redis).pipe(
        Effect.mapError((cause) => new RedisError({cause})),
        Effect.flatMap((ready) =>
          Effect.tryPromise({
            try: () => run(ready),
            catch: () => new RedisError({cause: 'Redis cache command failed'}),
          })
        ),
        Effect.timeoutFail({
          duration: cacheTimeoutMs,
          onTimeout: () => new RedisError({cause: 'Redis cache timeout'}),
        })
      ),
  })

export const redisGet = (
  key: string
): Effect.Effect<string | null, RedisError> =>
  withClient(null, async (redis) => await redis.get(key))

export const redisSetWithTtl = (
  key: string,
  value: string,
  ttlSeconds: number
): Effect.Effect<void, RedisError> =>
  withClient(undefined, async (redis) => {
    await redis.set(key, value, 'EX', ttlSeconds)
  })

export const redisDelete = (key: string): Effect.Effect<void, RedisError> =>
  withClient(undefined, async (redis) => {
    await redis.del(key)
  })
