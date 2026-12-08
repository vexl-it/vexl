import {
  LegalDocumentsVersion,
  type LegalDocuments,
} from '@vexl-next/domain/src/general/legalDocuments'
import {Array, Either, Option, Record, Schema} from 'effect'
import {
  APP_LOCALES,
  applyTranslationsUpload,
  buildTranslationPrompt,
  changedLocales,
  draftFromLatest,
  hasBlankEnglishDocument,
  needsTranslation,
  parseTranslationsUpload,
  setBannerLink,
  setBannerText,
  staleTranslations,
  toVersionInput,
  TRANSLATION_OUTPUT_PATH,
  translationTargetLocales,
  untranslatedBannerLocales,
  type LegalDocumentsDraft,
} from '../services/legalDocuments'
import {DEFAULT_BANNER} from '../services/legalDocumentsBannerDefaults'

const texts = (prefix: string): LegalDocuments => ({
  termsOfUse: `${prefix} terms`,
  privacyPolicy: `${prefix} privacy`,
  childSafety: `${prefix} child safety`,
})

const latest = Schema.decodeSync(LegalDocumentsVersion)({
  id: '5f0c8a8e-3c4b-4a43-9a4c-1f9d7c1b2a3e',
  publishedAt: 1_700_000_000_000,
  documents: {en: texts('en'), cs: texts('cs'), de: texts('de')},
  banner: null,
})

const withEnglishPrivacyPolicy = (
  draft: LegalDocumentsDraft
): LegalDocumentsDraft => ({
  ...draft,
  documents: {
    ...draft.documents,
    en: {...texts('en'), privacyPolicy: 'en privacy v2'},
  },
})

const upload = (value: unknown): string => JSON.stringify(value)

const withBanner = (draft: LegalDocumentsDraft): LegalDocumentsDraft => ({
  ...draft,
  showBanner: true,
})

describe('legal documents draft', () => {
  it('starts from every locale of the latest version, with the default banner off', () => {
    expect(draftFromLatest(Option.some(latest))).toEqual({
      documents: latest.documents,
      showBanner: false,
      banner: DEFAULT_BANNER,
    })
  })

  it('publishes without a banner while it is off', () => {
    expect(toVersionInput(draftFromLatest(Option.some(latest)))).toEqual(
      Either.right({documents: latest.documents, banner: Option.none()})
    )
  })

  it('publishes the banner with trimmed texts, dropping translations of edited English', () => {
    const draft = setBannerText(
      setBannerText(
        withBanner(draftFromLatest(Option.some(latest))),
        'title',
        '  New rules  '
      ),
      'rightButton',
      ' '
    )

    const input = toVersionInput(draft)
    if (Either.isLeft(input)) throw new Error(input.left)
    const banner = Option.getOrThrow(input.right.banner)

    expect(banner.title).toEqual({en: 'New rules'})
    expect(banner.description).toEqual(DEFAULT_BANNER.texts.description)
    expect(banner.leftButton).toEqual({
      text: DEFAULT_BANNER.texts.leftButton,
      link: 'https://app.vexl.it/link/?type=legal-document&document=termsOfUse',
    })
    expect(banner.rightButton).toBeUndefined()
  })

  it('hides a button with a blank text, ignoring its link', () => {
    const input = toVersionInput(
      setBannerLink(
        setBannerText(
          withBanner(draftFromLatest(Option.some(latest))),
          'leftButton',
          ''
        ),
        'leftButton',
        'not a link'
      )
    )
    if (Either.isLeft(input)) throw new Error(input.left)

    expect(Option.getOrThrow(input.right.banner).leftButton).toBeUndefined()
  })

  it.each([
    [
      'a blank title',
      (draft: LegalDocumentsDraft) => setBannerText(draft, 'title', ' '),
      'The banner needs an English title and description.',
    ],
    [
      'no button',
      (draft: LegalDocumentsDraft) =>
        setBannerText(
          setBannerText(draft, 'leftButton', ''),
          'rightButton',
          ''
        ),
      'The banner needs a button, or users cannot close it.',
    ],
    [
      'a link that is not https',
      (draft: LegalDocumentsDraft) =>
        setBannerLink(draft, 'leftButton', 'vexl.it/terms'),
      'Left button link must be a full https:// URL.',
    ],
  ])('refuses a banner with %s', (_, change, error) => {
    expect(
      toVersionInput(change(withBanner(draftFromLatest(Option.some(latest)))))
    ).toEqual(Either.left(error))
  })

  it('starts the first version with blank English documents only', () => {
    const draft = draftFromLatest(Option.none())

    expect(Record.keys(draft.documents)).toEqual(['en'])
    expect(Either.isLeft(toVersionInput(draft))).toBe(true)
  })

  it('lists locales still on the old text of a document whose English changed', () => {
    const draft = withEnglishPrivacyPolicy(draftFromLatest(Option.some(latest)))

    expect(staleTranslations(draft, latest)).toEqual([
      {type: 'privacyPolicy', locales: ['cs', 'de']},
    ])
    expect(changedLocales(draft, latest)).toEqual(['en'])
  })

  it('merges uploaded translations over the draft', () => {
    const draft = withEnglishPrivacyPolicy(draftFromLatest(Option.some(latest)))
    const parsed = parseTranslationsUpload(
      upload({
        de: {...texts('de v2'), banner: {title: 'Neue Regeln'}},
        fr: texts('fr'),
      })
    )
    if (Either.isLeft(parsed)) throw new Error(parsed.left.join('\n'))

    const merged = applyTranslationsUpload(draft, parsed.right)

    expect(merged.documents).toEqual({
      ...draft.documents,
      de: texts('de v2'),
      fr: texts('fr'),
    })
    expect(merged.banner.texts.title).toEqual({
      ...DEFAULT_BANNER.texts.title,
      de: 'Neue Regeln',
    })
    expect(staleTranslations(merged, latest)).toEqual([
      {type: 'privacyPolicy', locales: ['cs']},
    ])
    expect(changedLocales(merged, latest)).toEqual(['de', 'en', 'fr'])
  })
})

describe('translations upload', () => {
  it('drops translations of an English banner text the upload changes', () => {
    const parsed = parseTranslationsUpload(
      upload({
        en: {...texts('en'), banner: {title: 'New title'}},
        de: {...texts('de'), banner: {description: 'Neu'}},
      })
    )
    if (Either.isLeft(parsed)) throw new Error(parsed.left.join('\n'))

    const merged = applyTranslationsUpload(
      draftFromLatest(Option.some(latest)),
      parsed.right
    )

    expect(merged.banner.texts.title).toEqual({en: 'New title'})
    expect(merged.banner.texts.description).toEqual({
      ...DEFAULT_BANNER.texts.description,
      de: 'Neu',
    })
  })

  it.each([
    ['invalid JSON', '{"de": '],
    ['a missing document', upload({de: {termsOfUse: 'a', privacyPolicy: 'b'}})],
    [
      'a missing document next to a banner',
      upload({de: {termsOfUse: 'a', banner: {title: 'b'}}}),
    ],
    ['neither documents nor a banner', upload({de: {}})],
    ['a blank document', upload({de: {...texts('de'), childSafety: '  '}})],
    ['a misspelled field', upload({de: {...texts('de'), termsOfUze: 'a'}})],
    [
      'a misspelled banner field',
      upload({de: {...texts('de'), banner: {titel: 'a'}}}),
    ],
    ['a locale that is not a code', upload({German: texts('de')})],
    ['a list instead of an object', upload([texts('de')])],
  ])('refuses %s', (_, json) => {
    const result = parseTranslationsUpload(json)

    expect(Either.isLeft(result)).toBe(true)
  })

  it('accepts a banner-only locale and keeps its documents', () => {
    const draft = draftFromLatest(Option.some(latest))
    const parsed = parseTranslationsUpload(
      upload({de: {banner: {title: 'Neue Regeln'}}, sw: {banner: {title: 'X'}}})
    )
    if (Either.isLeft(parsed)) throw new Error(parsed.left.join('\n'))

    const merged = applyTranslationsUpload(draft, parsed.right)

    expect(merged.documents).toEqual(latest.documents)
    expect(merged.banner.texts.title).toMatchObject({
      de: 'Neue Regeln',
      sw: 'X',
    })
  })

  it('names the locale and field of each problem', () => {
    const result = parseTranslationsUpload(
      upload({
        de: {termsOfUse: 'a', privacyPolicy: 'b'},
        fr: {...texts('fr'), childSafety: ''},
        it: {},
      })
    )

    expect(result).toEqual(
      Either.left([
        'de.childSafety: is missing',
        'fr.childSafety: must not be empty',
        'it: needs the documents, a banner, or both',
      ])
    )
  })
})

describe('translation prompt', () => {
  it('detects when English documents changed or the banner lacks translations', () => {
    const untouched = draftFromLatest(Option.some(latest))
    const editedBanner = setBannerText(withBanner(untouched), 'title', 'New')

    expect(needsTranslation(untouched, Option.some(latest))).toBe(false)
    expect(
      needsTranslation(withEnglishPrivacyPolicy(untouched), Option.some(latest))
    ).toBe(true)
    expect(needsTranslation(withBanner(untouched), Option.some(latest))).toBe(
      false
    )
    expect(needsTranslation(editedBanner, Option.some(latest))).toBe(true)
    expect(untranslatedBannerLocales(editedBanner)).toEqual(APP_LOCALES)
    expect(
      untranslatedBannerLocales(
        setBannerText(withBanner(untouched), 'leftButton', '')
      )
    ).toEqual([])
    expect(
      needsTranslation(
        {
          ...untouched,
          documents: {...untouched.documents, de: texts('de v2')},
        },
        Option.some(latest)
      )
    ).toBe(false)
    expect(
      needsTranslation(draftFromLatest(Option.none()), Option.none())
    ).toBe(true)
  })

  it('detects blank English documents', () => {
    expect(hasBlankEnglishDocument(draftFromLatest(Option.none()))).toBe(true)
    expect(hasBlankEnglishDocument(draftFromLatest(Option.some(latest)))).toBe(
      false
    )
  })

  it('uses existing non-English locales and falls back to default locales on first version', () => {
    expect(
      translationTargetLocales(
        withEnglishPrivacyPolicy(draftFromLatest(Option.some(latest))),
        Option.some(latest)
      )
    ).toEqual(['cs', 'de'])
    expect(
      translationTargetLocales(draftFromLatest(Option.none()), Option.none())
    ).toEqual(APP_LOCALES)
  })

  it('adds app locales missing a translation of the shown banner', () => {
    const draft = withEnglishPrivacyPolicy(draftFromLatest(Option.some(latest)))

    expect(
      translationTargetLocales(withBanner(draft), Option.some(latest))
    ).toEqual(['cs', 'de'])
    expect(
      translationTargetLocales(
        setBannerText(withBanner(draft), 'title', 'New title'),
        Option.some(latest)
      )
    ).toEqual(APP_LOCALES)
  })

  it('translates only the banner, into the locales lacking it, when the documents did not change', () => {
    const draft = setBannerText(
      withBanner(draftFromLatest(Option.some(latest))),
      'title',
      'New title'
    )
    const parsed = parseTranslationsUpload(
      upload({de: {banner: {title: 'Neuer Titel'}}})
    )
    if (Either.isLeft(parsed)) throw new Error(parsed.left.join('\n'))
    const prompt = buildTranslationPrompt(draft, Option.some(latest))

    expect(
      translationTargetLocales(
        applyTranslationsUpload(draft, parsed.right),
        Option.some(latest)
      )
    ).toEqual(Array.filter(APP_LOCALES, (locale) => locale !== 'de'))
    expect(prompt).toContain('Translate the Vexl English app banner texts')
    expect(prompt).toContain('- `sw` (Swahili)')
    expect(prompt).toContain(
      'has ONLY `banner` (an object with ONLY `title`, `description`, `leftButton`, `rightButton`)'
    )
    expect(prompt).toContain('### App banner: Title (`banner.title`)')
    expect(prompt).not.toContain('termsOfUse')
    expect(prompt).not.toContain('en privacy')
    expect(prompt).not.toContain('legal language for each locale')
  })

  it('builds an agent-agnostic prompt asking for the subagent model, with English markdown and Downloads output', () => {
    const draft = withEnglishPrivacyPolicy(draftFromLatest(Option.some(latest)))
    const prompt = buildTranslationPrompt(draft, Option.some(latest))

    expect(prompt).toContain(TRANSLATION_OUTPUT_PATH)
    expect(prompt).toContain(
      'ask the user which model should be used for the translation subagents'
    )
    expect(prompt).toContain('spawn one subagent per target locale')
    expect(prompt.toLowerCase()).not.toContain('neon')
    expect(prompt).toContain('- `cs` (Czech)')
    expect(prompt).toContain('- `de` (German)')
    expect(prompt).not.toContain('- `en`')
    expect(prompt).toContain('en terms')
    expect(prompt).toContain('en privacy v2')
    expect(prompt).toContain('en child safety')
    expect(prompt).toContain('omit `banner`')
    expect(prompt).not.toContain('### App banner')
  })

  it('includes the shown banner texts when the banner is on', () => {
    const draft = setBannerText(
      setBannerText(
        withBanner(draftFromLatest(Option.some(latest))),
        'description',
        '  Clarified [fees](https://vexl.it).  '
      ),
      'rightButton',
      ''
    )
    const prompt = buildTranslationPrompt(draft, Option.some(latest))

    expect(prompt).toContain('"title": "<translated text>"')
    expect(prompt).toContain(
      '`banner` (an object with ONLY `title`, `description`, `leftButton`)'
    )
    expect(prompt).toContain(
      '### App banner: Description (`banner.description`)'
    )
    expect(prompt).toContain('Clarified [fees](https://vexl.it).')
    expect(prompt).not.toContain('banner.rightButton')
  })

  it('widens markdown fences when a document contains triple backticks', () => {
    const draft: LegalDocumentsDraft = {
      ...draftFromLatest(Option.some(latest)),
      documents: {
        ...latest.documents,
        en: {
          ...texts('en'),
          termsOfUse: 'Before\n```\ncode\n```\nAfter',
        },
      },
    }
    const prompt = buildTranslationPrompt(draft, Option.some(latest))

    expect(prompt).toContain(
      '````markdown\nBefore\n```\ncode\n```\nAfter\n````'
    )
  })
})
