import {type PgClient} from '@effect/sql-pg/PgClient'
import {type Fragment} from '@effect/sql/Statement'

/**
 * Main number of the account that owns the number in `hashColumn`: the owner's
 * main number when it is an extra number, otherwise the number itself.
 *
 * A scalar subquery rather than a join: Postgres then always probes the
 * user_extra_number primary key per row, while a join gets planned as a hash
 * join over the whole table.
 */
export const createAccountMainHashFragment = ({
  hashColumn,
  sql,
}: {
  hashColumn: Fragment
  sql: PgClient
}): Fragment => sql`
  COALESCE(
    (
      SELECT
        extra_number_owner.hash
      FROM
        user_extra_number extra_number
        INNER JOIN users extra_number_owner ON extra_number_owner.id = extra_number.user_id
      WHERE
        extra_number.hash = ${hashColumn}
    ),
    ${hashColumn}
  )
`

/**
 * Array of every number of the account registered with `mainHash`: the main
 * number followed by its extra numbers. Uncorrelated, so Postgres evaluates it
 * once per query.
 */
export const createAccountHashesFragment = ({
  mainHash,
  sql,
}: {
  mainHash: string
  sql: PgClient
}): Fragment => sql`
  ARRAY(
    SELECT
      ${mainHash}::VARCHAR
    UNION ALL
    SELECT
      extra_number.hash
    FROM
      user_extra_number extra_number
      INNER JOIN users extra_number_owner ON extra_number_owner.id = extra_number.user_id
    WHERE
      extra_number_owner.hash = ${mainHash}
  )
`
