import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'

// The app never shipped a release reading notify_about or changes_summary,
// so they are dropped instead of being converted into banners.
export default Effect.flatMap(
  SqlClient.SqlClient,
  (sql) => sql`
    DROP INDEX legal_documents_versions_notifying_published_at_idx;

    ALTER TABLE legal_documents_versions
    DROP COLUMN notify_about,
    DROP COLUMN changes_summary,
    ADD COLUMN banner jsonb;

    CREATE INDEX legal_documents_versions_banner_published_at_idx ON legal_documents_versions (published_at DESC)
    WHERE
      banner IS NOT NULL;
  `
)
