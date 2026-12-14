import {SqlClient} from '@effect/sql'
import {Array, Effect, Schema} from 'effect'
import {createHash} from 'node:crypto'
import {TransactionError, withDbTransaction} from './withDbTransaction'

export class PostgresLockBusy extends Schema.TaggedError<PostgresLockBusy>(
  'PostgresLockBusy'
)('PostgresLockBusy', {}) {}

// Only opaque, signed 64-bit IDs reach Postgres, including pg_locks.
const lockId = (resource: string): string =>
  createHash('sha256').update(resource).digest().readBigInt64BE().toString()

const lockFailed = (): TransactionError =>
  new TransactionError({cause: 'Failed to acquire PostgreSQL advisory lock'})

const tryAcquire = (
  sql: SqlClient.SqlClient,
  id: string
): Effect.Effect<boolean, TransactionError> =>
  sql<{acquired: boolean}>`
    SELECT
      pg_try_advisory_xact_lock(${id}::bigint) AS acquired
  `.pipe(
    Effect.mapError(lockFailed),
    Effect.flatMap(([row]) =>
      row ? Effect.succeed(row.acquired) : Effect.fail(lockFailed())
    )
  )

export type PostgresLock<R2 = never> = <A, E, R>(
  program: Effect.Effect<A, E, R>
) => Effect.Effect<A, E | TransactionError, R | R2 | SqlClient.SqlClient>

export const withPostgresLock =
  (resources: string | readonly string[]): PostgresLock =>
  (program) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const ids = Array.map(
        typeof resources === 'string' ? [resources] : resources,
        lockId
      )
      // Avoid changing lock_timeout for the common uncontended single lock.
      if (
        ids.length === 1 &&
        ids[0] !== undefined &&
        (yield* tryAcquire(sql, ids[0]))
      ) {
        return yield* program
      }
      const [previous] = yield* sql<{timeout: string}>`
        SELECT
          current_setting('lock_timeout') AS timeout
      `.pipe(Effect.mapError(lockFailed))
      if (!previous) return yield* lockFailed()
      yield* sql`
        SET
          LOCAL lock_timeout = '5s'
      `.pipe(Effect.mapError(lockFailed))
      // Acquire the whole batch in one order, even when requests overlap.
      yield* sql`
        SELECT
          pg_advisory_xact_lock(id)
        FROM
          (
            SELECT DISTINCT
              unnest(${ids}::BIGINT[]) AS id
            ORDER BY
              id
          ) AS locks
      `.pipe(Effect.mapError(lockFailed))
      yield* sql`
        SELECT
          set_config(
            'lock_timeout',
            ${previous.timeout},
            TRUE
          )
      `.pipe(Effect.mapError(lockFailed))
      return yield* program
    }).pipe(withDbTransaction)

export const tryWithPostgresLock =
  (resource: string) =>
  <A, E, R>(
    program: Effect.Effect<A, E, R>
  ): Effect.Effect<
    A,
    E | TransactionError | PostgresLockBusy,
    R | SqlClient.SqlClient
  > =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      if (!(yield* tryAcquire(sql, lockId(resource)))) {
        return yield* new PostgresLockBusy()
      }
      return yield* program
    }).pipe(withDbTransaction)
