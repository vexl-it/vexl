import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Array, Effect, flow, Schema} from 'effect'
import {UserRecordId} from '../domain'

export const createFindExtraNumbersOfUser = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)

  const query = SqlSchema.findAll({
    Request: UserRecordId,
    Result: Schema.Struct({hash: ServerHashedNumber}),
    execute: (userId) => sql`
      SELECT
        hash
      FROM
        user_extra_number
      WHERE
        user_id = ${userId}
    `,
  })

  return flow(
    query,
    Effect.map(Array.map((one) => one.hash)),
    UnexpectedServerError.wrapErrors('Error in findExtraNumbersOfUser'),
    Effect.withSpan('findExtraNumbersOfUser query')
  )
})
