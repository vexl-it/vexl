import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    ALTER TABLE message
    ADD COLUMN received_by_server_at TIMESTAMP WITH TIME ZONE
  `

  yield* sql`
    ALTER TABLE message
    ALTER COLUMN received_by_server_at
    SET DEFAULT clock_timestamp()
  `
})
