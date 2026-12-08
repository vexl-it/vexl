import {Schema} from 'effect'
import {HttpsUrlString} from '../utility/HttpsUrlString.brand'
import {UnixMilliseconds} from '../utility/UnixMilliseconds.brand'
import {VEXL_LINK_ORIGIN, VEXL_LINK_PATHNAME} from './appLinks'

export const LegalDocumentsVersionId = Schema.UUID.pipe(
  Schema.brand('LegalDocumentsVersionId')
)
export type LegalDocumentsVersionId = typeof LegalDocumentsVersionId.Type

/** Markdown texts of all legal documents in one locale. */
export const LegalDocuments = Schema.Struct({
  termsOfUse: Schema.String,
  privacyPolicy: Schema.String,
  childSafety: Schema.String,
})
export type LegalDocuments = typeof LegalDocuments.Type

export const LegalDocumentType = Schema.keyof(LegalDocuments)
export type LegalDocumentType = typeof LegalDocumentType.Type

export const LINK_TYPE_LEGAL_DOCUMENT = 'legal-document'

/** Opens the document's tab in the app. */
export const legalDocumentAppLink = (document: LegalDocumentType): string =>
  `${VEXL_LINK_ORIGIN}/${VEXL_LINK_PATHNAME}?type=${LINK_TYPE_LEGAL_DOCUMENT}&document=${document}`

/** Documents by locale. English is required and is the fallback. */
export const LegalDocumentsTranslations = Schema.Struct(
  {en: LegalDocuments},
  Schema.Record({key: Schema.String, value: LegalDocuments})
)
export type LegalDocumentsTranslations = typeof LegalDocumentsTranslations.Type

/** A text by locale. English is required and is the fallback. */
export const LocalizedText = Schema.Struct(
  {en: Schema.NonEmptyTrimmedString},
  Schema.Record({key: Schema.String, value: Schema.NonEmptyTrimmedString})
)
export type LocalizedText = typeof LocalizedText.Type

export const LegalDocumentsBannerButton = Schema.Struct({
  text: LocalizedText,
  /** Without a link the button only closes the banner. */
  link: Schema.optional(HttpsUrlString),
})
export type LegalDocumentsBannerButton = typeof LegalDocumentsBannerButton.Type

/** Tells app users that the documents changed. A missing button is hidden. */
export const LegalDocumentsBanner = Schema.Struct({
  title: LocalizedText,
  /** May contain Markdown links. */
  description: LocalizedText,
  leftButton: Schema.optional(LegalDocumentsBannerButton),
  rightButton: Schema.optional(LegalDocumentsBannerButton),
}).pipe(
  Schema.filter(
    ({leftButton, rightButton}) =>
      leftButton !== undefined ||
      rightButton !== undefined ||
      'needs a button, or users cannot close it'
  )
)
export type LegalDocumentsBanner = typeof LegalDocumentsBanner.Type

export const LegalDocumentsVersionInput = Schema.Struct({
  documents: LegalDocumentsTranslations,
  /** None for silent fixes. */
  banner: Schema.OptionFromNullOr(LegalDocumentsBanner),
})
export type LegalDocumentsVersionInput = typeof LegalDocumentsVersionInput.Type

/** One published, immutable version of the whole legal documents set. */
export const LegalDocumentsVersion = Schema.Struct({
  id: LegalDocumentsVersionId,
  publishedAt: UnixMilliseconds,
  ...LegalDocumentsVersionInput.fields,
})
export type LegalDocumentsVersion = typeof LegalDocumentsVersion.Type
