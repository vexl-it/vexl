import {PgClient} from '@effect/sql-pg'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* PgClient.PgClient

  yield* sql`
    ALTER TABLE backoffice_tv_slideshows
    ADD COLUMN IF NOT EXISTS public_slug text
  `

  yield* sql`
    CREATE UNIQUE INDEX IF NOT EXISTS backoffice_tv_slideshows_public_slug_idx ON backoffice_tv_slideshows (public_slug)
    WHERE
      public_slug IS NOT NULL
  `
})
