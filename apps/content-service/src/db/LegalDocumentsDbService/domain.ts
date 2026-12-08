import {
  LegalDocuments,
  LegalDocumentsBanner,
  LegalDocumentsTranslations,
  LegalDocumentsVersionId,
} from '@vexl-next/domain/src/general/legalDocuments'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Schema} from 'effect'

const UnixMillisecondsFromDate = Schema.transform(
  Schema.DateFromSelf,
  UnixMilliseconds,
  {
    strict: true,
    decode: (date) => date.getTime(),
    encode: (millis) => new Date(millis),
  }
)

// JSON columns are selected as text: the pg client would otherwise rename
// nested keys, mangling locale keys such as `pt_BR`.
export const LegalDocumentsVersionDbRecord = Schema.Struct({
  id: LegalDocumentsVersionId,
  publishedAt: UnixMillisecondsFromDate,
  documents: Schema.parseJson(LegalDocumentsTranslations),
  banner: Schema.OptionFromNullOr(Schema.parseJson(LegalDocumentsBanner)),
})

export const LatestLegalDocumentsDbRecord = Schema.Struct({
  publishedAt: UnixMillisecondsFromDate,
  en: Schema.parseJson(LegalDocuments),
  localized: Schema.NullOr(Schema.parseJson(LegalDocuments)),
})
export type LatestLegalDocumentsDbRecord =
  typeof LatestLegalDocumentsDbRecord.Type

export const LegalDocumentsUpdateDbRecord = Schema.Struct({
  publishedAt: UnixMillisecondsFromDate,
  banner: Schema.parseJson(LegalDocumentsBanner),
})
export type LegalDocumentsUpdateDbRecord =
  typeof LegalDocumentsUpdateDbRecord.Type
