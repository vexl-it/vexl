import {Schema} from 'effect'
import {UnixMilliseconds} from '../utility/UnixMilliseconds.brand'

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

/** Documents by locale. English is required and is the fallback. */
export const LegalDocumentsTranslations = Schema.Struct(
  {en: LegalDocuments},
  Schema.Record({key: Schema.String, value: LegalDocuments})
)
export type LegalDocumentsTranslations = typeof LegalDocumentsTranslations.Type

/** Optional "what changed" summary by locale. Empty when there is none. */
export const LegalDocumentsChangesSummary = Schema.Record({
  key: Schema.String,
  value: Schema.NonEmptyTrimmedString,
})
export type LegalDocumentsChangesSummary =
  typeof LegalDocumentsChangesSummary.Type

export const LegalDocumentsVersionInput = Schema.Struct({
  documents: LegalDocumentsTranslations,
  changesSummary: LegalDocumentsChangesSummary,
  /** Documents whose change users are told about. Empty for silent fixes. */
  notifyAbout: Schema.Array(LegalDocumentType),
})
export type LegalDocumentsVersionInput = typeof LegalDocumentsVersionInput.Type

/** One published, immutable version of the whole legal documents set. */
export const LegalDocumentsVersion = Schema.Struct({
  id: LegalDocumentsVersionId,
  publishedAt: UnixMilliseconds,
  ...LegalDocumentsVersionInput.fields,
})
export type LegalDocumentsVersion = typeof LegalDocumentsVersion.Type
