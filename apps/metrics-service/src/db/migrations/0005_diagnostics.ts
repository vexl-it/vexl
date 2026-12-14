import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.flatMap(
  SqlClient.SqlClient,
  (sql) => sql`
    CREATE TABLE diagnostic_reports (
      DAY date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
      digest text NOT NULL,
      report jsonb NOT NULL,
      locations jsonb,
      occurrences bigint NOT NULL DEFAULT 1,
      PRIMARY KEY (DAY, digest)
    );
  `
)
