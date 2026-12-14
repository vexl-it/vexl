import {SqlClient} from '@effect/sql'
import {Effect, Option, Schema} from 'effect'
import {randomUUID} from 'node:crypto'
import {type DatabaseMigration} from './loadMigrationsFromEffect'

export const repeatingTaskLeaseMigration = (id: number): DatabaseMigration => ({
  id,
  name: 'create_repeating_task_lease',
  migrationEffect: Effect.flatMap(
    SqlClient.SqlClient,
    (sql) => sql`
      CREATE TABLE repeating_task_lease (
        queue_name text PRIMARY KEY,
        owner_id uuid NOT NULL,
        expires_at timestamptz NOT NULL
      )
    `
  ),
})

export class PostgresLeaseBusy extends Schema.TaggedError<PostgresLeaseBusy>(
  'PostgresLeaseBusy'
)('PostgresLeaseBusy', {}) {}

export class PostgresLeaseError extends Schema.TaggedError<PostgresLeaseError>(
  'PostgresLeaseError'
)('PostgresLeaseError', {
  operation: Schema.Literal('acquire', 'renew', 'release', 'nested'),
}) {}

// Leave room for both the previous query and the next renewal before expiry.
const leaseSeconds = 60
const heartbeat = '20 seconds'
const queryTimeout = '15 seconds'

const leaseQuery =
  (operation: PostgresLeaseError['operation']) =>
  <A, E>(query: Effect.Effect<A, E>) => {
    const failed = (): PostgresLeaseError => new PostgresLeaseError({operation})
    return query.pipe(
      Effect.interruptible,
      Effect.mapError(failed),
      Effect.timeoutFail({duration: queryTimeout, onTimeout: failed})
    )
  }

export const tryWithPostgresLease =
  (queueName: string) =>
  <A, E, R>(task: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      // A lease must be visible to other replicas before the task starts.
      if (
        Option.isSome(
          yield* Effect.serviceOption(SqlClient.TransactionConnection)
        )
      ) {
        return yield* new PostgresLeaseError({operation: 'nested'})
      }

      const sql = yield* SqlClient.SqlClient
      const owner = randomUUID()
      const acquire = sql`
        INSERT INTO
          repeating_task_lease (queue_name, owner_id, expires_at)
        VALUES
          (
            ${queueName},
            ${owner},
            clock_timestamp() + make_interval(secs => ${leaseSeconds})
          )
        ON CONFLICT (queue_name) DO UPDATE
        SET
          owner_id = EXCLUDED.owner_id,
          expires_at = EXCLUDED.expires_at
        WHERE
          repeating_task_lease.expires_at <= clock_timestamp()
        RETURNING
          1
      `.pipe(
        leaseQuery('acquire'),
        Effect.flatMap(([row]) =>
          row ? Effect.void : Effect.fail(new PostgresLeaseBusy())
        )
      )

      const renew = sql`
        UPDATE repeating_task_lease
        SET
          expires_at = clock_timestamp() + make_interval(secs => ${leaseSeconds})
        WHERE
          queue_name = ${queueName}
          AND owner_id = ${owner}
          AND expires_at > clock_timestamp()
        RETURNING
          1
      `.pipe(
        leaseQuery('renew'),
        Effect.flatMap(([row]) =>
          row
            ? Effect.void
            : Effect.fail(new PostgresLeaseError({operation: 'renew'}))
        ),
        Effect.delay(heartbeat),
        Effect.forever
      )

      const release = sql`
        DELETE FROM repeating_task_lease
        WHERE
          queue_name = ${queueName}
          AND owner_id = ${owner}
      `.pipe(
        leaseQuery('release'),
        Effect.catchAll(() =>
          Effect.logWarning(
            'Failed to release recurring task lease. It will expire automatically.'
          )
        )
      )

      return yield* Effect.acquireUseRelease(
        acquire,
        () => Effect.raceFirst(task, renew),
        () => release
      )
    })
