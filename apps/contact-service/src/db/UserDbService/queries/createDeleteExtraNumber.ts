import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Effect, flow} from 'effect'

export const createDeleteExtraNumber = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)

  const query = SqlSchema.void({
    Request: ServerHashedNumber,
    execute: (hash) => sql`
      DELETE FROM user_extra_number
      WHERE
        hash = ${hash}
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error in deleteExtraNumber'),
    Effect.withSpan('deleteExtraNumber query')
  )
})
