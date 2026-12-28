import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql` DROP TABLE IF EXISTS stats `

  yield* sql` DROP TABLE IF EXISTS "group" `

  yield* sql` DROP TABLE IF EXISTS databasechangelog `

  yield* sql` DROP TABLE IF EXISTS databasechangeloglock `
})
