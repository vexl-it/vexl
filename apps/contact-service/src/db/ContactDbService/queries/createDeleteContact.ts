import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Effect, flow, Schema} from 'effect'

const DeleteContactParams = Schema.Struct({
  hashFrom: ServerHashedNumber,
  hashTo: ServerHashedNumber,
})
export type DeleteContactParams = typeof DeleteContactParams.Type

export const createDeleteContact = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)

  const query = SqlSchema.void({
    Request: DeleteContactParams,
    execute: (params) => sql`
      DELETE FROM user_contact
      WHERE
        hash_from = ${params.hashFrom}
        AND hash_to = ${params.hashTo}
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error in deleteContact'),
    Effect.withSpan('deleteContact query')
  )
})
