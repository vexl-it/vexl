import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    ALTER TABLE message
    ADD COLUMN expires_at DATE
  `

  yield* sql`
    UPDATE message
    SET
      expires_at = now() + interval '30 day'
  `

  yield* sql`
    ALTER TABLE message
    ALTER COLUMN expires_at
    SET NOT NULL
  `
})
