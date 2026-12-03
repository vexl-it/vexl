import {HttpApiBuilder} from '@effect/platform/index'
import {
  type NotFoundError,
  type UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {type LegalDocuments} from '@vexl-next/domain/src/general/legalDocuments'
import {
  type LegalDocumentsResponse,
  type LegalDocumentsUpdateNotice,
} from '@vexl-next/rest-api/src/services/content/contracts'
import {ContentInternalApiSpecification} from '@vexl-next/rest-api/src/services/content/internalSpecification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Array, Effect, Option, Record, String} from 'effect'
import {LegalDocumentsDbService} from '../db/LegalDocumentsDbService'
import {type LatestLegalDocumentsDbRecord} from '../db/LegalDocumentsDbService/domain'
import {findLocalized} from '../utils/localeCandidates'
import {orNotFound} from './cms/orNotFound'

const withEnglishFallback = ({
  en,
  localized,
}: LatestLegalDocumentsDbRecord): LegalDocuments =>
  localized === null
    ? en
    : Record.map(en, (enText, type) =>
        String.isNonEmpty(String.trim(localized[type]))
          ? localized[type]
          : enText
      )

export const getLegalDocuments = (
  locale: string
): Effect.Effect<
  LegalDocumentsResponse,
  NotFoundError | UnexpectedServerError,
  LegalDocumentsDbService
> =>
  LegalDocumentsDbService.pipe(
    Effect.flatMap((db) => db.findLatestLegalDocuments(locale)),
    orNotFound,
    Effect.map((latest) => ({
      publishedAt: latest.publishedAt,
      documents: withEnglishFallback(latest),
    })),
    Effect.withSpan('getLegalDocuments'),
    makeEndpointEffect
  )

export const getLegalDocumentsUpdateNotices = (
  language: Option.Option<string>
): Effect.Effect<
  readonly LegalDocumentsUpdateNotice[],
  UnexpectedServerError,
  LegalDocumentsDbService
> =>
  LegalDocumentsDbService.pipe(
    Effect.flatMap((db) => db.listRecentLegalDocumentsUpdates),
    Effect.map(
      Array.map(({publishedAt, notifyAbout, changesSummary}) => ({
        publishedAt,
        documents: notifyAbout,
        changesSummary: language.pipe(
          Option.flatMap((one) => findLocalized(changesSummary, one)),
          Option.orElse(() => Record.get(changesSummary, 'en'))
        ),
      }))
    )
  )

export const listLegalDocumentsVersionsHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'LegalDocuments',
  'listLegalDocumentsVersions',
  () =>
    LegalDocumentsDbService.pipe(
      Effect.flatMap((db) => db.listLegalDocumentsVersions),
      Effect.map((versions) => ({versions})),
      Effect.withSpan('listLegalDocumentsVersions'),
      makeEndpointEffect
    )
)

export const publishLegalDocumentsVersionHandler = HttpApiBuilder.handler(
  ContentInternalApiSpecification,
  'LegalDocuments',
  'publishLegalDocumentsVersion',
  ({payload}) =>
    LegalDocumentsDbService.pipe(
      Effect.flatMap((db) => db.insertLegalDocumentsVersion(payload)),
      Effect.withSpan('publishLegalDocumentsVersion'),
      makeEndpointEffect
    )
)
