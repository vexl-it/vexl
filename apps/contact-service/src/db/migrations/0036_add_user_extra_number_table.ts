import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.flatMap(
  SqlClient.SqlClient,
  (sql) => sql`
    CREATE TABLE user_extra_number (
      hash varchar NOT NULL CONSTRAINT pk_user_extra_number PRIMARY KEY,
      user_id bigint NOT NULL CONSTRAINT fk_user_extra_number_user REFERENCES users (id) ON DELETE CASCADE
    );

    CREATE INDEX user_extra_number_user_id_ix ON user_extra_number (user_id);
  `
)
