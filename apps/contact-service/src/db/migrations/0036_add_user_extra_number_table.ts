import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

// A number is either the main number of one account (users.hash) or an extra
// number of one account (user_extra_number.hash), never both. The advisory
// lock serializes concurrent writers of the same hash, so the EXISTS check
// sees a racing transaction's row once it commits.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    SET
      LOCAL lock_timeout = '5s'
  `

  yield* sql`
    CREATE TABLE user_extra_number (
      hash varchar NOT NULL CONSTRAINT pk_user_extra_number PRIMARY KEY,
      user_id bigint NOT NULL CONSTRAINT fk_user_extra_number_user REFERENCES users (id) ON DELETE CASCADE
    )
  `

  yield* sql`
    CREATE INDEX user_extra_number_user_id_ix ON user_extra_number (user_id)
  `

  yield* sql`
    CREATE FUNCTION ensure_phone_hash_in_one_table () RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'UPDATE' AND NEW.hash IS NOT DISTINCT FROM OLD.hash THEN
        RETURN NEW;
      END IF;

      IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'Phone hash writes require READ COMMITTED isolation' USING ERRCODE = 'feature_not_supported';
      END IF;

      PERFORM pg_advisory_xact_lock(hashtextextended(NEW.hash, 36));

      IF TG_TABLE_NAME = 'users' THEN
        IF EXISTS (SELECT 1 FROM user_extra_number WHERE hash = NEW.hash) THEN
          RAISE EXCEPTION 'Hash is already used as an extra number' USING ERRCODE = 'unique_violation';
        END IF;
      ELSIF EXISTS (SELECT 1 FROM users WHERE hash = NEW.hash) THEN
        RAISE EXCEPTION 'Hash is already used as a main number' USING ERRCODE = 'unique_violation';
      END IF;

      RETURN NEW;
    END;
    $$
  `

  yield* sql`
    CREATE TRIGGER users_hash_not_extra_number
    BEFORE INSERT OR UPDATE OF hash ON users FOR EACH ROW
    EXECUTE FUNCTION ensure_phone_hash_in_one_table ()
  `

  yield* sql`
    CREATE TRIGGER user_extra_number_hash_not_main_number
    BEFORE INSERT OR UPDATE OF hash ON user_extra_number FOR EACH ROW
    EXECUTE FUNCTION ensure_phone_hash_in_one_table ()
  `
})
