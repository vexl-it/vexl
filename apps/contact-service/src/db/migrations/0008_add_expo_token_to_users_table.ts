import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS expo_token text
  `

  yield* sql` CREATE INDEX idx_users_expo_token ON users (expo_token) `
})
