import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    ALTER TABLE users
    DROP COLUMN IF EXISTS expo_token,
    DROP COLUMN IF EXISTS firebase_token
  `

  yield* sql`
    ALTER TABLE club_member
    DROP COLUMN IF EXISTS notification_token
  `
})
