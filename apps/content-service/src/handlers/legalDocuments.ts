import {HttpApiBuilder} from '@effect/platform/index'
import {
  type NotFoundError,
  type UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {
  type LegalDocuments,
  type LegalDocumentsBannerButton,
  type LocalizedText,
} from '@vexl-next/domain/src/general/legalDocuments'
import {
  type LegalDocumentsResponse,
  type LegalDocumentsUpdateNotice,
  type LegalDocumentsUpdateNoticeButton,
} from '@vexl-next/rest-api/src/services/content/contracts'
import {ContentInternalApiSpecification} from '@vexl-next/rest-api/src/services/content/internalSpecification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Array, Effect, Option, Record, String} from 'effect'
import {LegalDocumentsDbService} from '../db/LegalDocumentsDbService'
import {
  type LatestLegalDocumentsDbRecord,
  type LegalDocumentsUpdateDbRecord,
} from '../db/LegalDocumentsDbService/domain'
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

const noticeFromBanner =
  (language: Option.Option<string>) =>
  ({
    publishedAt,
    banner,
  }: LegalDocumentsUpdateDbRecord): LegalDocumentsUpdateNotice => {
    const localize = (text: LocalizedText): string =>
      language.pipe(
        Option.flatMap((one) => findLocalized(text, one)),
        Option.getOrElse(() => text.en)
      )
    const toNoticeButton = (
      button: LegalDocumentsBannerButton | undefined
    ): Option.Option<LegalDocumentsUpdateNoticeButton> =>
      Option.map(Option.fromNullable(button), ({text, link}) => ({
        text: localize(text),
        link: Option.fromNullable(link),
      }))

    return {
      publishedAt,
      title: localize(banner.title),
      description: localize(banner.description),
      leftButton: toNoticeButton(banner.leftButton),
      rightButton: toNoticeButton(banner.rightButton),
    }
  }

export const getLegalDocumentsUpdateNotices = (
  language: Option.Option<string>
): Effect.Effect<
  readonly LegalDocumentsUpdateNotice[],
  UnexpectedServerError,
  LegalDocumentsDbService
> =>
  LegalDocumentsDbService.pipe(
    Effect.flatMap((db) => db.listRecentLegalDocumentsUpdates),
    Effect.map(Array.map(noticeFromBanner(language)))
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
