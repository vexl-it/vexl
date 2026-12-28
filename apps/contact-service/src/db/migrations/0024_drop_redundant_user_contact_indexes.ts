import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql` DROP INDEX IF EXISTS "7b3205d35731428c8ff0_ix" `

  yield* sql` DROP INDEX IF EXISTS "6d6d93381c6f4dc58dc1_ix" `
})
