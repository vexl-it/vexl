import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    UPDATE users
    SET
      expo_token = NULL
    WHERE
      id IN (
        SELECT
          id
        FROM
          (
            SELECT
              id,
              row_number() OVER (
                PARTITION BY
                  expo_token
                ORDER BY
                  refreshed_at DESC NULLS LAST,
                  id DESC
              ) AS rn
            FROM
              users
            WHERE
              expo_token IS NOT NULL
          ) ranked
        WHERE
          rn > 1
      )
  `

  yield* sql`
    UPDATE users
    SET
      vexl_notification_token = NULL
    WHERE
      id IN (
        SELECT
          id
        FROM
          (
            SELECT
              id,
              row_number() OVER (
                PARTITION BY
                  vexl_notification_token
                ORDER BY
                  refreshed_at DESC NULLS LAST,
                  id DESC
              ) AS rn
            FROM
              users
            WHERE
              vexl_notification_token IS NOT NULL
          ) ranked
        WHERE
          rn > 1
      )
  `

  yield* sql`
    CREATE UNIQUE INDEX users_expo_token_unique_ix ON users (expo_token)
  `

  yield* sql`
    CREATE UNIQUE INDEX users_vexl_notification_token_unique_ix ON users (vexl_notification_token)
  `
})
