import {
  LegalDocuments,
  LegalDocumentsVersionInput,
  type LegalDocumentsVersion,
  type LegalDocumentType,
} from '@vexl-next/domain/src/general/legalDocuments'
import {HttpsUrlString} from '@vexl-next/domain/src/utility/HttpsUrlString.brand'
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
import {DEFAULT_BANNER} from './legalDocumentsBannerDefaults'

export const DOCUMENT_NAMES: Readonly<Record<LegalDocumentType, string>> = {
  termsOfUse: 'Terms of use',
  privacyPolicy: 'Privacy policy',
  childSafety: 'Child safety policy',
}
export const DOCUMENT_TYPES = Record.keys(DOCUMENT_NAMES)

export type BannerButtonField = 'leftButton' | 'rightButton'
export type BannerTextField = 'title' | 'description' | BannerButtonField

export const BANNER_FIELD_NAMES: Readonly<Record<BannerTextField, string>> = {
  title: 'Title',
  description: 'Description',
  leftButton: 'Left button',
  rightButton: 'Right button',
}
const BANNER_TEXT_FIELDS = Record.keys(BANNER_FIELD_NAMES)

/** Non-English locales the app ships, so the only ones that see the banner. */
export const APP_LOCALES: readonly string[] = [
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
type TextByLocale = Readonly<Record<string, string>>

export interface LegalDocumentsBannerDraft {
  /** A button with a blank English text is hidden. */
  readonly texts: Readonly<Record<BannerTextField, TextByLocale>>
  /** Blank for a button that only closes the banner. */
  readonly links: Readonly<Record<BannerButtonField, string>>
}

/** The whole set to publish as the next version. */
export interface LegalDocumentsDraft {
  readonly documents: DocumentsByLocale
  readonly showBanner: boolean
  readonly banner: LegalDocumentsBannerDraft
}

const EMPTY_DOCUMENTS: LegalDocuments = {
  termsOfUse: '',
  privacyPolicy: '',
  childSafety: '',
}

/** Every locale of the latest version; the banner starts off, with the defaults. */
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
  showBanner: false,
  banner: DEFAULT_BANNER,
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

export const bannerText = (
  draft: LegalDocumentsDraft,
  field: BannerTextField,
  locale: string
): string =>
  Option.getOrElse(Record.get(draft.banner.texts[field], locale), () => '')

/** Drops the translations, as they translate the previous English text. */
export const setBannerText = (
  draft: LegalDocumentsDraft,
  field: BannerTextField,
  text: string
): LegalDocumentsDraft => ({
  ...draft,
  banner: {
    ...draft.banner,
    texts: {...draft.banner.texts, [field]: {en: text}},
  },
})

export const setBannerLink = (
  draft: LegalDocumentsDraft,
  field: BannerButtonField,
  link: string
): LegalDocumentsDraft => ({
  ...draft,
  banner: {...draft.banner, links: {...draft.banner.links, [field]: link}},
})

/** Banner texts users see: none when the banner is off, no hidden buttons. */
const shownBannerFields = (draft: LegalDocumentsDraft): BannerTextField[] =>
  draft.showBanner
    ? Array.filter(
        BANNER_TEXT_FIELDS,
        (field) => !isBlank(bannerText(draft, field, 'en'))
      )
    : []

/** App locales missing a translation of a shown banner text. They show English instead. */
export const untranslatedBannerLocales = (
  draft: LegalDocumentsDraft
): string[] =>
  Array.filter(APP_LOCALES, (locale) =>
    Array.some(shownBannerFields(draft), (field) =>
      isBlank(bannerText(draft, field, locale))
    )
  )

export const differsFromLatest = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>,
  locale: string,
  type: LegalDocumentType
): boolean =>
  Option.exists(latest, (version) => !isSameText(draft, version)(locale, type))

/** False when only the banner changed, so the documents keep their translations. */
export const documentsNeedTranslation = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>
): boolean =>
  Option.isNone(latest) ||
  Array.some(DOCUMENT_TYPES, (type) =>
    differsFromLatest(draft, latest, 'en', type)
  )

export const needsTranslation = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>
): boolean =>
  documentsNeedTranslation(draft, latest) ||
  Array.isNonEmptyReadonlyArray(untranslatedBannerLocales(draft))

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

const bannerError = (draft: LegalDocumentsDraft): Option.Option<string> => {
  const blankEnglish = (field: BannerTextField): boolean =>
    isBlank(bannerText(draft, field, 'en'))
  if (!draft.showBanner) return Option.none()
  if (blankEnglish('title') || blankEnglish('description'))
    return Option.some('The banner needs an English title and description.')

  const shownButtons = Array.filter(
    ['leftButton', 'rightButton'] satisfies BannerButtonField[],
    (field) => !blankEnglish(field)
  )
  if (!Array.isNonEmptyReadonlyArray(shownButtons))
    return Option.some('The banner needs a button, or users cannot close it.')

  return Array.findFirst(shownButtons, (field) => {
    const link = draft.banner.links[field].trim()
    return link === '' || Schema.is(HttpsUrlString)(link)
      ? Option.none()
      : Option.some(
          `${BANNER_FIELD_NAMES[field]} link must be a full https:// URL.`
        )
  })
}

const trimmedTexts = (texts: TextByLocale): TextByLocale =>
  Record.filterMap(texts, (text) =>
    Option.liftPredicate(text.trim(), (trimmed) => trimmed !== '')
  )

const bannerInput = (draft: LegalDocumentsDraft): unknown => {
  const {texts, links} = draft.banner
  const button = (field: BannerButtonField): unknown => {
    if (isBlank(bannerText(draft, field, 'en'))) return undefined
    const link = links[field].trim()
    return {
      text: trimmedTexts(texts[field]),
      link: link === '' ? undefined : link,
    }
  }
  return {
    title: trimmedTexts(texts.title),
    description: trimmedTexts(texts.description),
    leftButton: button('leftButton'),
    rightButton: button('rightButton'),
  }
}

/** Left is the reason the draft cannot be published. */
export const toVersionInput = (
  draft: LegalDocumentsDraft
): Either.Either<LegalDocumentsVersionInput, string> =>
  Option.match(
    Option.orElse(blankDocumentError(draft), () => bannerError(draft)),
    {
      onSome: Either.left,
      onNone: () =>
        pipe(
          Schema.decodeUnknownEither(LegalDocumentsVersionInput)({
            documents: draft.documents,
            banner: draft.showBanner ? bannerInput(draft) : null,
          }),
          Either.mapLeft(ParseResult.TreeFormatter.formatErrorSync)
        ),
    }
  )

const NonBlankString = Schema.String.pipe(
  Schema.filter((text) => !isBlank(text) || 'must not be empty')
)

const LocaleCode = Schema.String.pipe(
  Schema.pattern(/^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/)
)

const TranslatedDocument = Schema.optionalWith(NonBlankString, {exact: true})

/** All three documents, a banner, or both. */
const TranslatedLocale = Schema.Struct({
  termsOfUse: TranslatedDocument,
  privacyPolicy: TranslatedDocument,
  childSafety: TranslatedDocument,
  banner: Schema.optionalWith(
    Schema.partialWith(
      Schema.Struct({
        title: NonBlankString,
        description: NonBlankString,
        leftButton: NonBlankString,
        rightButton: NonBlankString,
      }),
      {exact: true}
    ),
    {exact: true}
  ),
}).pipe(
  Schema.filter((locale) => {
    const missing = Array.filter(
      DOCUMENT_TYPES,
      (type) => locale[type] === undefined
    )
    return missing.length === DOCUMENT_TYPES.length
      ? locale.banner !== undefined || 'needs the documents, a banner, or both'
      : Array.map(missing, (type) => ({path: [type], message: 'is missing'}))
  })
)

const TranslationsUpload = Schema.parseJson(
  Schema.Record({key: LocaleCode, value: TranslatedLocale}).annotations({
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

/** Uploaded texts replace the draft's; the others stay as they are, unless the upload changes the English banner text they translate. */
export const applyTranslationsUpload = (
  draft: LegalDocumentsDraft,
  upload: TranslationsUpload
): LegalDocumentsDraft => ({
  ...draft,
  documents: {
    ...draft.documents,
    ...Record.filterMap(upload, (locale) =>
      Option.liftPredicate(
        Struct.omit(locale, 'banner'),
        Schema.is(LegalDocuments)
      )
    ),
  },
  banner: {
    ...draft.banner,
    texts: Record.map(draft.banner.texts, (byLocale, field) => {
      const uploaded = Record.filterMap(upload, ({banner}) =>
        Option.fromNullable(banner?.[field])
      )
      const englishChanged = Option.exists(
        Record.get(uploaded, 'en'),
        (english) => english !== byLocale.en
      )
      return {...(englishChanged ? {} : byLocale), ...uploaded}
    }),
  },
})

/** Existing document locales plus app locales the banner lacks a translation for. Only the latter when the documents keep their translations. */
export const translationTargetLocales = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>
): readonly string[] => {
  if (!documentsNeedTranslation(draft, latest))
    return untranslatedBannerLocales(draft)
  const existing = Array.filter(
    sortedLocales(draft.documents),
    (locale) => locale !== 'en'
  )
  return Array.isNonEmptyReadonlyArray(existing)
    ? Array.sort(
        Array.union(existing, untranslatedBannerLocales(draft)),
        Order.string
      )
    : APP_LOCALES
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

/** Builds a copy-paste prompt for an AI agent to translate the English draft into all target locales, leaving out unchanged documents. */
export const buildTranslationPrompt = (
  draft: LegalDocumentsDraft,
  latest: Option.Option<LegalDocumentsVersion>
): string => {
  const includeDocuments = documentsNeedTranslation(draft, latest)
  const documentTypes = includeDocuments ? DOCUMENT_TYPES : []
  const locales = translationTargetLocales(draft, latest)
  const bannerFields = shownBannerFields(draft)
  const includeBanner = Array.isNonEmptyReadonlyArray(bannerFields)
  const exampleLocale = Option.getOrElse(Array.head(locales), () => 'cs')

  const localeFieldsExample = JSON.stringify(
    {
      ...Record.fromEntries(
        Array.map(documentTypes, (type) => [type, '<translated Markdown>'])
      ),
      ...(includeBanner
        ? {
            banner: Record.fromEntries(
              Array.map(bannerFields, (field) => [field, '<translated text>'])
            ),
          }
        : {}),
    },
    null,
    2
  )

  const bannerKey = `\`banner\` (an object with ONLY ${Array.join(
    Array.map(bannerFields, (field) => `\`${field}\``),
    ', '
  )})`
  const requiredKeys = includeDocuments
    ? includeBanner
      ? `\`termsOfUse\`, \`privacyPolicy\`, \`childSafety\`, and ${bannerKey}`
      : '`termsOfUse`, `privacyPolicy`, and `childSafety` (omit `banner`)'
    : bannerKey

  const sourceSections = pipe(
    documentTypes,
    Array.map(
      (type) =>
        `### ${DOCUMENT_NAMES[type]} (\`${type}\`)\n\n${fencedMarkdown(
          draftText(draft, 'en', type)
        )}`
    )
  )

  const bannerSections = Array.map(
    bannerFields,
    (field) =>
      `### App banner: ${BANNER_FIELD_NAMES[field]} (\`banner.${field}\`)\n\n${fencedMarkdown(
        bannerText(draft, field, 'en').trim()
      )}`
  )

  return Array.join(
    [
      `Translate the Vexl English ${includeDocuments ? 'legal documents' : 'app banner texts'} below into every target locale and save a single JSON file ready to upload to the Vexl backoffice at:`,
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
      '3. Pass each subagent the full English source texts below and have it write its single-locale JSON object to `/tmp/vexl-legal-translations/<locale>.json` with this exact shape:',
      '',
      '```json',
      localeFieldsExample,
      '```',
      '',
      `4. After all subagents finish, run a script to merge every \`/tmp/vexl-legal-translations/<locale>.json\` file into one top-level JSON object keyed by locale code (e.g. \`{"${exampleLocale}": { ... }}\`) — do NOT include \`"en"\`.`,
      '5. Validate the merged JSON before saving:',
      '   - Valid UTF-8 JSON.',
      '   - Contains every target locale listed above and does not contain `"en"`.',
      `   - Every locale object has ONLY ${requiredKeys}, with no extra keys. Every text, including each \`banner\` value, is a non-empty string.`,
      `6. Write the validated JSON to \`${TRANSLATION_OUTPUT_PATH}\`, remove \`/tmp/vexl-legal-translations\`, and report the final file path.`,
      '',
      '## Translation guidelines',
      '',
      ...(includeDocuments
        ? [
            '- Translate accurately and naturally into clear legal language for each locale. Do not omit, summarize, or invent clauses.',
          ]
        : []),
      '- Preserve the Markdown structure: headings, bullet/numbered lists, bold/italic emphasis, line breaks, and links (`[translated link text](original-url)`).',
      '- Keep brand names, legal entity names, acronyms, URLs, and email addresses untranslated (e.g. `Vexl`, `Vexl Foundation`, `Vexl s.r.o.`, `Bitcoin`, `BTC`, `KYC`).',
      '- If `docs/brand-narrative/translator-brief.md` is available in your workspace, follow its glossary for Vexl terms while keeping legal phrasing accurate.',
      ...(includeBanner
        ? [
            '- The `banner` texts are short copy of a banner in the Vexl mobile app telling users the documents changed. Keep them short and in the app’s friendly tone, not legal language.',
          ]
        : []),
      '',
      '## English source texts',
      '',
      Array.join([...sourceSections, ...bannerSections], '\n\n'),
    ],
    '\n'
  )
}
