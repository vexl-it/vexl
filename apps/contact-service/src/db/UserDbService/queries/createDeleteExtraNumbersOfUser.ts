import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {Effect, flow} from 'effect'
import {UserRecordId} from '../domain'

export const createDeleteExtraNumbersOfUser = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)

  const query = SqlSchema.void({
    Request: UserRecordId,
    execute: (userId) => sql`
      DELETE FROM user_extra_number
      WHERE
        user_id = ${userId}
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error in deleteExtraNumbersOfUser'),
    Effect.withSpan('deleteExtraNumbersOfUser query')
  )
})
