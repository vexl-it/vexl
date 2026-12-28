import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    ALTER TABLE club
    ADD COLUMN made_inactive_reason text DEFAULT NULL
  `

  yield* sql`
    UPDATE club
    SET
      made_inactive_reason = CASE
        WHEN valid_until < now() THEN 'EXPIRED'
        WHEN report >= report_limit THEN 'FLAGGED'
        ELSE 'UNKNOWN'
      END
    WHERE
      made_inactive_at IS NOT NULL
  `
})
