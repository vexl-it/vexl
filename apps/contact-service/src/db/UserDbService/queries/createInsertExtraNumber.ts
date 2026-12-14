import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Effect, flow, Schema} from 'effect'
import {UserRecordId} from '../domain'

export const ExtraNumberParams = Schema.Struct({
  hash: ServerHashedNumber,
  userId: UserRecordId,
})
export type ExtraNumberParams = typeof ExtraNumberParams.Type

export const createInsertExtraNumber = Effect.gen(function* () {
  const sql = yield* PgClient.PgClient

  const query = SqlSchema.void({
    Request: ExtraNumberParams,
    execute: (params) => sql`
      INSERT INTO
        user_extra_number ${sql.insert(params)}
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error in insertExtraNumber'),
    Effect.withSpan('insertExtraNumber query')
  )
})
