import {SqlClient} from '@effect/sql'
import {tryWithPostgresLease} from '@vexl-next/server-utils/src/tryWithPostgresLease'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {Deferred, Effect, Fiber, Option, TestClock, TestContext} from 'effect'
import {runPromiseInMockedEnvironment} from './utils/runPromiseInMockedEnvironment'

describe('recurring task leases', () => {
  it('skips a competing tick and lets the task commit independently', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const lease = tryWithPostgresLease('test-job')
        const started = yield* Deferred.make<undefined>()
        yield* sql`CREATE TABLE lease_test (value int)`
        const holder = yield* Effect.gen(function* () {
          expect(
            Option.isNone(
              yield* Effect.serviceOption(SqlClient.TransactionConnection)
            )
          ).toBe(true)
          yield* sql`
            INSERT INTO
              lease_test
            VALUES
              (1)
          `.pipe(withDbTransaction)
          yield* Deferred.succeed(started, undefined)
          yield* Effect.never
        }).pipe(lease, Effect.fork)

        yield* Deferred.await(started).pipe(Effect.timeout('5 seconds'))
        expect(
          yield* sql`
            SELECT
              value
            FROM
              lease_test
          `
        ).toEqual([{value: 1}])
        const busy = yield* Effect.dieMessage('entered a busy job').pipe(
          lease,
          Effect.flip
        )
        expect(busy._tag).toBe('PostgresLeaseBusy')
        yield* Effect.void.pipe(tryWithPostgresLease('another-job'))
        yield* Fiber.interrupt(holder)
        yield* Effect.void.pipe(lease)
        expect(
          yield* sql`
            SELECT
              1
            FROM
              repeating_task_lease
          `
        ).toHaveLength(0)
      })
    )
  })

  it('renews, interrupts a stale owner and preserves its successor', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const lease = tryWithPostgresLease('renewable')
        const started = yield* Deferred.make<undefined>()
        const holder = yield* Deferred.succeed(started, undefined).pipe(
          Effect.zipRight(Effect.never),
          lease,
          Effect.flip,
          Effect.fork
        )
        yield* Deferred.await(started)
        yield* sql`
          UPDATE repeating_task_lease
          SET
            expires_at = clock_timestamp() + interval '10 seconds'
          WHERE
            queue_name = 'renewable'
        `
        yield* TestClock.adjust('20 seconds')
        const renewed = sql`
          SELECT
            1
          FROM
            repeating_task_lease
          WHERE
            queue_name = 'renewable'
            AND expires_at > clock_timestamp() + interval '40 seconds'
        `
        yield* renewed.pipe(
          Effect.repeat({until: (rows) => rows.length > 0, times: 20})
        )
        expect(yield* renewed).toHaveLength(1)

        yield* sql`
          UPDATE repeating_task_lease
          SET
            expires_at = clock_timestamp()
          WHERE
            queue_name = 'renewable'
        `
        yield* Effect.gen(function* () {
          yield* TestClock.adjust('20 seconds')
          expect(yield* Fiber.join(holder)).toMatchObject({
            _tag: 'PostgresLeaseError',
            operation: 'renew',
          })
          expect(yield* Effect.void.pipe(lease, Effect.flip)).toMatchObject({
            _tag: 'PostgresLeaseBusy',
          })
        }).pipe(lease)
      }).pipe(Effect.provide(TestContext.TestContext))
    )
  })

  it('releases after task failure and refuses an enclosing transaction', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const lease = tryWithPostgresLease('failed-job')
        expect(yield* Effect.fail('failed').pipe(lease, Effect.flip)).toBe(
          'failed'
        )
        yield* Effect.void.pipe(lease)
        expect(
          yield* Effect.void.pipe(lease, withDbTransaction, Effect.flip)
        ).toMatchObject({
          _tag: 'PostgresLeaseError',
          operation: 'nested',
        })
      })
    )
  })
})
