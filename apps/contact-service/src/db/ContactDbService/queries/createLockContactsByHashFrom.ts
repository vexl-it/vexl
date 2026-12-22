import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Effect, flow} from 'effect'

export const createLockContactsByHashFrom = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)

  const query = SqlSchema.void({
    Request: ServerHashedNumber,
    // Seed 37 keeps this apart from the ensure_phone_hash_in_one_table
    // trigger, which locks the same hashes with seed 36.
    execute: (hash) => sql`
      SELECT
        pg_advisory_xact_lock(
          hashtextextended (${hash}, 37)
        )
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error in lockContactsByHashFrom'),
    Effect.withSpan('lockContactsByHashFrom query')
  )
})
