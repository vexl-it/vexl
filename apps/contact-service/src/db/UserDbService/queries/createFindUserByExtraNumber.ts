import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Effect, flow} from 'effect'
import {UserRecord} from '../domain'

export const createFindUserByExtraNumber = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)

  const query = SqlSchema.findOne({
    Request: ServerHashedNumber,
    Result: UserRecord,
    execute: (hash) => sql`
      SELECT
        users.*
      FROM
        user_extra_number
        INNER JOIN users ON users.id = user_extra_number.user_id
      WHERE
        user_extra_number.hash = ${hash}
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error in findUserByExtraNumber'),
    Effect.withSpan('findUserByExtraNumber query')
  )
})
