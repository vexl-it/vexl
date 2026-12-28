import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    ALTER TABLE club_invitation_link
    ADD CONSTRAINT club_invitation_link_code_format CHECK (code ~ '^[23456789abcdefghjkmnpqrtuvwxy]{10}$') NOT VALID
  `

  yield* sql`
    DELETE FROM club_invitation_link
    WHERE
      length(code) = 6
  `

  yield* sql`
    ALTER TABLE club_invitation_link VALIDATE CONSTRAINT club_invitation_link_code_format
  `
})
