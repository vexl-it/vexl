import {SqlClient} from '@effect/sql'
import {Effect} from 'effect'
import legalDocumentsSnapshot from './legalDocumentsSnapshot.json'

// Plain SQL over the snapshot so later schema changes can't break this
// migration. Idempotent: seeds only an empty table.
export default Effect.flatMap(
  SqlClient.SqlClient,
  (sql) => sql`
    INSERT INTO
      legal_documents_versions (documents, changes_summary)
    SELECT
      ${JSON.stringify(legalDocumentsSnapshot)}::jsonb -> 'documents',
      '{}'::jsonb
    WHERE
      NOT EXISTS (
        SELECT
          1
        FROM
          legal_documents_versions
      )
  `
)
