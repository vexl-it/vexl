import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {Effect, flow} from 'effect'
import {ExtraNumberParams} from './createInsertExtraNumber'

export const createDeleteExtraNumberOfUser = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)

  const query = SqlSchema.void({
    Request: ExtraNumberParams,
    execute: (params) => sql`
      DELETE FROM user_extra_number
      WHERE
        hash = ${params.hash}
        AND user_id = ${params.userId}
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error in deleteExtraNumberOfUser'),
    Effect.withSpan('deleteExtraNumberOfUser query')
  )
})
