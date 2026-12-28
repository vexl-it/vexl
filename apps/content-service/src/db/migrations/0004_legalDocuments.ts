import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    CREATE TABLE legal_documents_versions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      published_at timestamptz NOT NULL DEFAULT now(),
      documents jsonb NOT NULL,
      changes_summary jsonb NOT NULL,
      notify_about jsonb NOT NULL DEFAULT '[]'
    )
  `

  yield* sql`
    CREATE INDEX legal_documents_versions_published_at_idx ON legal_documents_versions (published_at DESC)
  `

  yield* sql`
    CREATE INDEX legal_documents_versions_notifying_published_at_idx ON legal_documents_versions (published_at DESC)
    WHERE
      notify_about <> '[]'
  `
})
