import {
  LegalDocumentsVersionInput,
  type LegalDocuments,
  type LegalDocumentsVersion,
  type LegalDocumentType,
} from '@vexl-next/domain/src/general/legalDocuments'
import {
  Array,
  Either,
  Equal,
  Option,
  Order,
  ParseResult,
  pipe,
  Record,
  Schema,
  Struct,
} from 'effect'

export const DOCUMENT_NAMES: Readonly<Record<LegalDocumentType, string>> = {
  termsOfUse: 'Terms of use',
  privacyPolicy: 'Privacy policy',
  childSafety: 'Child safety policy',
}
export const DOCUMENT_TYPES = Record.keys(DOCUMENT_NAMES)

export type EditedLocale = 'en' | 'cs'
export const EDITED_LOCALES: readonly EditedLocale[] = ['en', 'cs']
export const LOCALE_NAMES: Readonly<Record<EditedLocale, string>> = {
  en: 'English',
  cs: 'Czech',
}

type DocumentsByLocale = Readonly<Record<string, LegalDocuments>>

/** The whole set to publish as the next version. */
export interface LegalDocumentsDraft {
  readonly documents: DocumentsByLocale
  readonly changesSummary: Readonly<Record<string, string>>
  readonly notifyAbout: readonly LegalDocumentType[]
}

const EMPTY_DOCUMENTS: LegalDocuments = {
  termsOfUse: '',
  privacyPolicy: '',
  childSafety: '',
}

/** Every locale of the latest version; the summary starts empty. */
export const draftFromLatest = (
  latest: Option.Option<LegalDocumentsVersion>
): LegalDocumentsDraft => ({
  documents: {
    en: EMPTY_DOCUMENTS,
    cs: EMPTY_DOCUMENTS,
    ...Option.match(latest, {
      onNone: () => ({}),
      onSome: (version) => version.documents,
    }),
  },
  changesSummary: {},
  notifyAbout: [],
})

export const sortedLocales = (
  byLocale: Readonly<Record<string, unknown>>
): string[] => Array.sort(Record.keys(byLocale), Order.string)

const textOf = (
  documents: DocumentsByLocale,
  locale: string,
  type: LegalDocumentType
): Option.Option<string> =>
  Option.map(Record.get(documents, locale), (texts) => texts[type])

const isSameText =
  (draft: LegalDocumentsDraft, latest: LegalDocumentsVersion) =>
  (locale: string, type: LegalDocumentType): boolean =>
    Equal.equals(
      textOf(draft.documents, locale, type),
      textOf(latest.documents, locale, type)
    )

export const draftText = (
  draft: LegalDocumentsDraft,
  locale: string,
  type: LegalDocumentType
): string => Option.getOrElse(textOf(draft.documents, locale, type), () => '')

export const differsFromLatest = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>,
  locale: string,
  type: LegalDocumentType
): boolean =>
  Option.exists(latest, (version) => !isSameText(draft, version)(locale, type))

/** Locales with any document text that differs from the latest version. */
export const changedLocales = (
  draft: LegalDocumentsDraft,
  latest: LegalDocumentsVersion
): string[] =>
  Array.filter(sortedLocales(draft.documents), (locale) =>
    Array.some(
      DOCUMENT_TYPES,
      (type) => !isSameText(draft, latest)(locale, type)
    )
  )

/** Documents with a text that differs from the latest version in any locale. */
export const changedDocuments = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>
): LegalDocumentType[] =>
  Array.filter(DOCUMENT_TYPES, (type) =>
    Option.match(latest, {
      onNone: () => true,
      onSome: (version) =>
        Array.some(
          sortedLocales(draft.documents),
          (locale) => !isSameText(draft, version)(locale, type)
        ),
    })
  )

export const setNotifyAbout = (
  draft: LegalDocumentsDraft,
  type: LegalDocumentType,
  notify: boolean
): LegalDocumentsDraft => ({
  ...draft,
  notifyAbout: Array.filter(DOCUMENT_TYPES, (one) =>
    one === type ? notify : Array.contains(draft.notifyAbout, one)
  ),
})

export const documentNames = (types: readonly LegalDocumentType[]): string =>
  Array.join(
    Array.map(types, (type) => DOCUMENT_NAMES[type].toLowerCase()),
    ', '
  )

export interface StaleTranslations {
  readonly type: LegalDocumentType
  readonly locales: readonly string[]
}

/** Documents whose English text changed, with the locales still on the old text. */
export const staleTranslations = (
  draft: LegalDocumentsDraft,
  latest: LegalDocumentsVersion
): StaleTranslations[] =>
  pipe(
    DOCUMENT_TYPES,
    Array.filter((type) => !isSameText(draft, latest)('en', type)),
    Array.map((type) => ({
      type,
      locales: Array.filter(
        sortedLocales(draft.documents),
        (locale) => locale !== 'en' && isSameText(draft, latest)(locale, type)
      ),
    })),
    Array.filter(({locales}) => Array.isNonEmptyReadonlyArray(locales))
  )

const isBlank = (text: string): boolean => text.trim() === ''

const blankDocumentError = (
  draft: LegalDocumentsDraft
): Option.Option<string> =>
  pipe(
    sortedLocales(draft.documents),
    Array.flatMap((locale) =>
      Array.map(DOCUMENT_TYPES, (type) => ({locale, type}))
    ),
    Array.findFirst(({locale, type}) =>
      Option.exists(textOf(draft.documents, locale, type), isBlank)
    ),
    Option.map(
      ({locale, type}) =>
        `${DOCUMENT_NAMES[type]} in "${locale}" is empty. Every document needs a text in every locale.`
    )
  )

/** Left is the reason the draft cannot be published. */
export const toVersionInput = (
  draft: LegalDocumentsDraft
): Either.Either<LegalDocumentsVersionInput, string> =>
  Option.match(blankDocumentError(draft), {
    onSome: Either.left,
    onNone: () =>
      pipe(
        Schema.decodeUnknownEither(LegalDocumentsVersionInput)({
          documents: draft.documents,
          changesSummary: Record.filterMap(draft.changesSummary, (summary) =>
            Option.liftPredicate(summary.trim(), (trimmed) => trimmed !== '')
          ),
          notifyAbout: draft.notifyAbout,
        }),
        Either.mapLeft(ParseResult.TreeFormatter.formatErrorSync)
      ),
  })

const NonBlankString = Schema.String.pipe(
  Schema.filter((text) => !isBlank(text) || 'must not be empty')
)

const LocaleCode = Schema.String.pipe(
  Schema.pattern(/^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/)
)

const TranslationsUpload = Schema.parseJson(
  Schema.Record({
    key: LocaleCode,
    value: Schema.Struct({
      termsOfUse: NonBlankString,
      privacyPolicy: NonBlankString,
      childSafety: NonBlankString,
      changesSummary: Schema.optionalWith(Schema.String, {exact: true}),
    }),
  }).annotations({
    message: () =>
      'Expected an object with locale codes as keys, like {"de": {"termsOfUse": "…", …}}',
  })
)
export type TranslationsUpload = typeof TranslationsUpload.Type

/** Left lists every problem found, each prefixed with where it is. */
export const parseTranslationsUpload = (
  json: string
): Either.Either<TranslationsUpload, readonly string[]> =>
  pipe(
    Schema.decodeEither(TranslationsUpload, {
      errors: 'all',
      onExcessProperty: 'error',
    })(json),
    Either.mapLeft((error) =>
      Array.map(
        ParseResult.ArrayFormatter.formatErrorSync(error),
        ({path, message}) =>
          Array.isNonEmptyReadonlyArray(path)
            ? `${Array.join(Array.map(path, String), '.')}: ${message}`
            : message
      )
    )
  )

/** Uploaded locales replace the draft's; the others stay as they are. */
export const applyTranslationsUpload = (
  draft: LegalDocumentsDraft,
  upload: TranslationsUpload
): LegalDocumentsDraft => ({
  ...draft,
  documents: {
    ...draft.documents,
    ...Record.map(upload, (locale) => Struct.omit(locale, 'changesSummary')),
  },
  changesSummary: {
    ...draft.changesSummary,
    ...Record.filterMap(upload, ({changesSummary}) =>
      Option.fromNullable(changesSummary)
    ),
  },
})
