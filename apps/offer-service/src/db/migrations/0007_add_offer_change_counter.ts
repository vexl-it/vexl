import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql` CREATE SEQUENCE IF NOT EXISTS offer_change_counter_seq `

  yield* sql`
    COMMENT ON SEQUENCE offer_change_counter_seq IS 'Shared by offer_public.update_counter and offer_private.update_counter; intentionally not OWNED BY a single column.'
  `

  yield* sql`
    ALTER TABLE offer_public
    ADD COLUMN IF NOT EXISTS update_counter BIGINT
  `

  yield* sql`
    ALTER TABLE offer_private
    ADD COLUMN IF NOT EXISTS update_counter BIGINT
  `

  yield* sql`
    UPDATE offer_public
    SET
      update_counter = nextval('offer_change_counter_seq')
    WHERE
      update_counter IS NULL
  `

  yield* sql`
    UPDATE offer_private
    SET
      update_counter = nextval('offer_change_counter_seq')
    WHERE
      update_counter IS NULL
  `

  yield* sql`
    ALTER TABLE offer_public
    ALTER COLUMN update_counter
    SET NOT NULL
  `

  yield* sql`
    ALTER TABLE offer_private
    ALTER COLUMN update_counter
    SET NOT NULL
  `

  yield* sql`
    ALTER TABLE offer_public
    ALTER COLUMN update_counter
    SET DEFAULT nextval('offer_change_counter_seq')
  `

  yield* sql`
    ALTER TABLE offer_private
    ALTER COLUMN update_counter
    SET DEFAULT nextval('offer_change_counter_seq')
  `

  yield* sql`
    CREATE INDEX IF NOT EXISTS offer_public_update_counter_ix ON offer_public (update_counter)
  `

  yield* sql`
    CREATE INDEX IF NOT EXISTS offer_private_user_public_key_update_counter_id_ix ON offer_private (user_public_key, update_counter, id)
  `
})
