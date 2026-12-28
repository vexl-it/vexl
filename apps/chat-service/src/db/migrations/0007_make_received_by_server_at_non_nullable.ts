import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    UPDATE message
    SET
      received_by_server_at = now()
    WHERE
      received_by_server_at IS NULL
  `

  yield* sql`
    ALTER TABLE message
    ALTER COLUMN received_by_server_at
    SET NOT NULL
  `
})
