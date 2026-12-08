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

/** Fallback when publishing the very first version with no prior locales. */
export const DEFAULT_TARGET_LOCALES: readonly string[] = [
  'bg',
  'cs',
  'de',
  'es',
  'fr',
  'it',
  'ja',
  'nl',
  'pl',
  'pt',
  'sk',
  'sw',
  'zh',
]

export const TRANSLATION_OUTPUT_PATH =
  '~/Downloads/vexl-legal-documents-translations.json'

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

export const draftSummary = (
  draft: LegalDocumentsDraft,
  locale: string
): string =>
  Option.getOrElse(Record.get(draft.changesSummary, locale), () => '')

export const differsFromLatest = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>,
  locale: string,
  type: LegalDocumentType
): boolean =>
  Option.exists(latest, (version) => !isSameText(draft, version)(locale, type))

export const hasEnglishChanges = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>
): boolean =>
  Option.isNone(latest) ||
  Array.some(DOCUMENT_TYPES, (type) =>
    differsFromLatest(draft, latest, 'en', type)
  ) ||
  !isBlank(draftSummary(draft, 'en'))

export const hasBlankEnglishDocument = (draft: LegalDocumentsDraft): boolean =>
  Array.some(DOCUMENT_TYPES, (type) => isBlank(draftText(draft, 'en', type)))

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

export const translationTargetLocales = (
  draft: LegalDocumentsDraft
): readonly string[] => {
  const existing = Array.filter(
    sortedLocales(draft.documents),
    (locale) => locale !== 'en'
  )
  return Array.isNonEmptyReadonlyArray(existing)
    ? existing
    : DEFAULT_TARGET_LOCALES
}

const languageNames = (() => {
  try {
    return Option.some(new Intl.DisplayNames(['en'], {type: 'language'}))
  } catch {
    return Option.none<Intl.DisplayNames>()
  }
})()

const localeBullet = (locale: string): string => {
  const name = Option.flatMap(languageNames, (display) => {
    try {
      return Option.fromNullable(display.of(locale))
    } catch {
      return Option.none<string>()
    }
  })
  return Option.match(name, {
    onNone: () => `- \`${locale}\``,
    onSome: (label) =>
      label === locale ? `- \`${locale}\`` : `- \`${locale}\` (${label})`,
  })
}

const fencedMarkdown = (content: string): string => {
  const longestRun = Array.reduce(content.match(/`+/g) ?? [], 0, (max, run) =>
    Math.max(max, run.length)
  )
  const fence = '`'.repeat(Math.max(3, longestRun + 1))
  return `${fence}markdown\n${content}\n${fence}`
}

/** Builds a copy-paste prompt for an AI agent to translate the English draft into all target locales. */
export const buildTranslationPrompt = (draft: LegalDocumentsDraft): string => {
  const locales = translationTargetLocales(draft)
  const summary = draftSummary(draft, 'en').trim()
  const includeSummary = summary !== ''
  const exampleLocale = Option.getOrElse(Array.head(locales), () => 'cs')

  const localeFieldsExample = JSON.stringify(
    {
      termsOfUse: '<translated Markdown>',
      privacyPolicy: '<translated Markdown>',
      childSafety: '<translated Markdown>',
      ...(includeSummary ? {changesSummary: '<translated summary>'} : {}),
    },
    null,
    2
  )

  const requiredKeys = includeSummary
    ? '`termsOfUse`, `privacyPolicy`, `childSafety`, and `changesSummary`'
    : '`termsOfUse`, `privacyPolicy`, and `childSafety` (omit `changesSummary`)'

  const sourceSections = pipe(
    DOCUMENT_TYPES,
    Array.map(
      (type) =>
        `### ${DOCUMENT_NAMES[type]} (\`${type}\`)\n\n${fencedMarkdown(
          draftText(draft, 'en', type)
        )}`
    )
  )

  const allSections = includeSummary
    ? Array.append(
        sourceSections,
        `### What changed (\`changesSummary\`)\n\n${fencedMarkdown(summary)}`
      )
    : sourceSections

  return Array.join(
    [
      'Translate the Vexl English legal documents below into every target locale and save a single JSON file ready to upload to the Vexl backoffice at:',
      '',
      `\`${TRANSLATION_OUTPUT_PATH}\``,
      '',
      '## Target locales',
      '',
      Array.join(Array.map(locales, localeBullet), '\n'),
      '',
      '## Workflow',
      '',
      '1. Before spawning any subagents, ask the user which model should be used for the translation subagents and wait for their answer.',
      '2. Once the user picks a model, spawn one subagent per target locale (run them in parallel) using that model.',
      '3. Pass each subagent the full English source documents below and have it write its single-locale JSON object to `/tmp/vexl-legal-translations/<locale>.json` with this exact shape:',
      '',
      '```json',
      localeFieldsExample,
      '```',
      '',
      `4. After all subagents finish, run a script to merge every \`/tmp/vexl-legal-translations/<locale>.json\` file into one top-level JSON object keyed by locale code (e.g. \`{"${exampleLocale}": { ... }}\`) — do NOT include \`"en"\`.`,
      '5. Validate the merged JSON before saving:',
      '   - Valid UTF-8 JSON.',
      '   - Contains every target locale listed above and does not contain `"en"`.',
      `   - Every locale object has ONLY ${requiredKeys}, with no extra keys and every value a non-empty string.`,
      `6. Write the validated JSON to \`${TRANSLATION_OUTPUT_PATH}\`, remove \`/tmp/vexl-legal-translations\`, and report the final file path.`,
      '',
      '## Translation guidelines',
      '',
      '- Translate accurately and naturally into clear legal language for each locale. Do not omit, summarize, or invent clauses.',
      '- Preserve the Markdown structure: headings, bullet/numbered lists, bold/italic emphasis, line breaks, and links (`[translated link text](original-url)`).',
      '- Keep brand names, legal entity names, acronyms, URLs, and email addresses untranslated (e.g. `Vexl`, `Vexl Foundation`, `Vexl s.r.o.`, `Bitcoin`, `BTC`, `KYC`).',
      '- If `docs/brand-narrative/translator-brief.md` is available in your workspace, follow its glossary for Vexl terms while keeping legal phrasing accurate.',
      '',
      '## English source documents',
      '',
      Array.join(allSections, '\n\n'),
    ],
    '\n'
  )
}
