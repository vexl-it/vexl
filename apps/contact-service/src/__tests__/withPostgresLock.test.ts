import {SqlClient} from '@effect/sql'
import {withDbTransaction} from '@vexl-next/server-utils/src/withDbTransaction'
import {
  tryWithPostgresLock,
  withPostgresLock,
} from '@vexl-next/server-utils/src/withPostgresLock'
import {Deferred, Effect, Fiber} from 'effect'
import {runPromiseInMockedEnvironment} from './utils/runPromiseInMockedEnvironment'

describe('PostgreSQL advisory locks', () => {
  it.each(['commit', 'rollback'])(
    'holds all resources through the outer transaction until %s',
    async (end) => {
      await runPromiseInMockedEnvironment(
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient
          const locked = yield* Deferred.make<undefined>()
          const finish = yield* Deferred.make<undefined>()
          const holder = yield* Effect.gen(function* () {
            yield* sql`
              SET
                LOCAL lock_timeout = '2s'
            `
            yield* Effect.void.pipe(withPostgresLock(['b', 'a', 'a']))
            const [settings] = yield* sql<{timeout: string}>`
              SELECT
                current_setting('lock_timeout') AS timeout
            `
            expect(settings?.timeout).toBe('2s')
            yield* Deferred.succeed(locked, undefined)
            yield* Deferred.await(finish)
            if (end === 'rollback') return yield* Effect.fail('rollback')
            return 'commit'
          }).pipe(withDbTransaction, Effect.merge, Effect.fork)

          yield* Deferred.await(locked).pipe(Effect.timeout('5 seconds'))
          for (const id of ['a', 'b']) {
            const busy = yield* Effect.dieMessage(
              'entered a locked resource'
            ).pipe(tryWithPostgresLock(id), Effect.flip)
            expect(busy._tag).toBe('PostgresLockBusy')
          }
          yield* Effect.void.pipe(tryWithPostgresLock('c'))

          yield* Deferred.succeed(finish, undefined)
          expect(yield* Fiber.join(holder)).toBe(end)
          yield* Effect.void.pipe(withPostgresLock(['a', 'b']))
        })
      )
    }
  )

  it('times out a blocked acquisition without running the waiting program', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const locked = yield* Deferred.make<undefined>()
        const holder = yield* Deferred.succeed(locked, undefined).pipe(
          Effect.zipRight(Effect.never),
          withPostgresLock('held'),
          Effect.fork
        )
        yield* Deferred.await(locked).pipe(Effect.timeout('5 seconds'))
        const error = yield* Effect.dieMessage(
          'entered a locked resource'
        ).pipe(
          withPostgresLock('held'),
          Effect.flip,
          Effect.timeout('10 seconds')
        )
        expect(error._tag).toBe('TransactionError')
        yield* Fiber.interrupt(holder)
        yield* Effect.void.pipe(tryWithPostgresLock('held'))
      })
    )
  })
})
