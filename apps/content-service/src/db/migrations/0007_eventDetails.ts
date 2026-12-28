import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.flatMap(
  SqlClient.SqlClient,
  (sql) => sql`
    ALTER TABLE events
    ADD COLUMN organizer text,
    ADD COLUMN note text;
  `
)
