import {SqlClient, SqlSchema} from '@effect/sql'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {
  LegalDocumentsVersionInput,
  type LegalDocumentsVersion,
} from '@vexl-next/domain/src/general/legalDocuments'
import {
  Array,
  Context,
  Duration,
  Effect,
  Layer,
  Schema,
  type Option,
} from 'effect'
import {localeCandidates} from '../../utils/localeCandidates'
import {
  LatestLegalDocumentsDbRecord,
  LegalDocumentsUpdateDbRecord,
  LegalDocumentsVersionDbRecord,
} from './domain'

// Read on every app start, while new versions are published rarely
const UPDATES_CACHE_TTL = Duration.minutes(1)
const MAX_UPDATES = 10

export interface LegalDocumentsDbOperations {
  insertLegalDocumentsVersion: (
    input: LegalDocumentsVersionInput
  ) => Effect.Effect<LegalDocumentsVersion, UnexpectedServerError>
  /** Newest first. */
  listLegalDocumentsVersions: Effect.Effect<
    readonly LegalDocumentsVersion[],
    UnexpectedServerError
  >
  /** Only the English and the requested locale's documents of the latest version. */
  findLatestLegalDocuments: (
    locale: string
  ) => Effect.Effect<
    Option.Option<LatestLegalDocumentsDbRecord>,
    UnexpectedServerError
  >
  /** The most recent versions notifying about a document, newest first. Cached briefly. */
  listRecentLegalDocumentsUpdates: Effect.Effect<
    readonly LegalDocumentsUpdateDbRecord[],
    UnexpectedServerError
  >
}

export class LegalDocumentsDbService extends Context.Tag(
  'LegalDocumentsDbService'
)<LegalDocumentsDbService, LegalDocumentsDbOperations>() {
  static readonly Live = Layer.effect(
    LegalDocumentsDbService,
    Effect.gen(function* (_) {
      const sql = yield* _(SqlClient.SqlClient)

      const insertLegalDocumentsVersion = SqlSchema.single({
        Request: LegalDocumentsVersionInput,
        Result: LegalDocumentsVersionDbRecord,
        execute: (input) => sql`
          INSERT INTO
            legal_documents_versions (documents, changes_summary, notify_about)
          VALUES
            (
              ${JSON.stringify(input.documents)}::jsonb,
              ${JSON.stringify(input.changesSummary)}::jsonb,
              ${JSON.stringify(Array.dedupe(input.notifyAbout))}::jsonb
            )
          RETURNING
            id,
            published_at,
            documents::text AS documents,
            changes_summary::text AS changes_summary,
            notify_about::text AS notify_about
        `,
      })

      const listLegalDocumentsVersions = SqlSchema.findAll({
        Request: Schema.Void,
        Result: LegalDocumentsVersionDbRecord,
        execute: () => sql`
          SELECT
            id,
            published_at,
            documents::text AS documents,
            changes_summary::text AS changes_summary,
            notify_about::text AS notify_about
          FROM
            legal_documents_versions
          ORDER BY
            published_at DESC
        `,
      })

      const findLatestLegalDocuments = SqlSchema.findOne({
        Request: Schema.String,
        Result: LatestLegalDocumentsDbRecord,
        execute: (locale) => {
          const [exact, baseLanguage] = localeCandidates(locale)
          return sql`
            SELECT
              published_at,
              (documents -> 'en')::text AS en,
              COALESCE(
                documents -> ${exact}::text,
                documents -> ${baseLanguage}::text
              )::text AS localized
            FROM
              legal_documents_versions
            ORDER BY
              published_at DESC
            LIMIT
              1
          `
        },
      })

      const listRecentLegalDocumentsUpdates = SqlSchema.findAll({
        Request: Schema.Void,
        Result: LegalDocumentsUpdateDbRecord,
        execute: () => sql`
          SELECT
            published_at,
            notify_about::text AS notify_about,
            changes_summary::text AS changes_summary
          FROM
            legal_documents_versions
          WHERE
            notify_about <> '[]'
          ORDER BY
            published_at DESC
          LIMIT
            ${MAX_UPDATES}
        `,
      })

      const [cachedRecentLegalDocumentsUpdates, invalidateRecentUpdates] =
        yield* _(
          listRecentLegalDocumentsUpdates().pipe(
            UnexpectedServerError.wrapErrors(
              'Error in listRecentLegalDocumentsUpdates query'
            ),
            Effect.withSpan('listRecentLegalDocumentsUpdates query'),
            Effect.cachedInvalidateWithTTL(UPDATES_CACHE_TTL)
          )
        )

      return {
        insertLegalDocumentsVersion: (input) =>
          insertLegalDocumentsVersion(input).pipe(
            Effect.tap(() => invalidateRecentUpdates),
            UnexpectedServerError.wrapErrors(
              'Error in insertLegalDocumentsVersion query'
            ),
            Effect.withSpan('insertLegalDocumentsVersion query')
          ),
        listLegalDocumentsVersions: listLegalDocumentsVersions().pipe(
          UnexpectedServerError.wrapErrors(
            'Error in listLegalDocumentsVersions query'
          ),
          Effect.withSpan('listLegalDocumentsVersions query')
        ),
        findLatestLegalDocuments: (locale) =>
          findLatestLegalDocuments(locale).pipe(
            UnexpectedServerError.wrapErrors(
              'Error in findLatestLegalDocuments query'
            ),
            Effect.withSpan('findLatestLegalDocuments query')
          ),
        listRecentLegalDocumentsUpdates: cachedRecentLegalDocumentsUpdates,
      }
    })
  )
}
