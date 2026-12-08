import {
  LegalDocumentsVersion,
  type LegalDocuments,
} from '@vexl-next/domain/src/general/legalDocuments'
import {Either, Option, Record, Schema} from 'effect'
import {
  applyTranslationsUpload,
  buildTranslationPrompt,
  changedDocuments,
  changedLocales,
  DEFAULT_TARGET_LOCALES,
  draftFromLatest,
  hasBlankEnglishDocument,
  hasEnglishChanges,
  parseTranslationsUpload,
  setNotifyAbout,
  staleTranslations,
  toVersionInput,
  TRANSLATION_OUTPUT_PATH,
  translationTargetLocales,
  type LegalDocumentsDraft,
} from '../services/legalDocuments'

const texts = (prefix: string): LegalDocuments => ({
  termsOfUse: `${prefix} terms`,
  privacyPolicy: `${prefix} privacy`,
  childSafety: `${prefix} child safety`,
})

const latest = Schema.decodeSync(LegalDocumentsVersion)({
  id: '5f0c8a8e-3c4b-4a43-9a4c-1f9d7c1b2a3e',
  publishedAt: 1_700_000_000_000,
  documents: {en: texts('en'), cs: texts('cs'), de: texts('de')},
  changesSummary: {en: 'Old summary'},
  notifyAbout: ['privacyPolicy'],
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

describe('legal documents draft', () => {
  it('starts from every locale of the latest version, without notifying or a summary', () => {
    expect(draftFromLatest(Option.some(latest))).toEqual({
      documents: latest.documents,
      changesSummary: {},
      notifyAbout: [],
    })
  })

  it('publishes the whole set with trimmed, non-empty summaries', () => {
    const draft: LegalDocumentsDraft = {
      ...draftFromLatest(Option.some(latest)),
      changesSummary: {en: '  New rules  ', cs: '   '},
      notifyAbout: ['termsOfUse'],
    }

    expect(toVersionInput(draft)).toEqual(
      Either.right({
        documents: latest.documents,
        changesSummary: {en: 'New rules'},
        notifyAbout: ['termsOfUse'],
      })
    )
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

  it('keeps the documents to notify about in a stable order', () => {
    const draft = setNotifyAbout(
      setNotifyAbout(
        setNotifyAbout(
          draftFromLatest(Option.some(latest)),
          'childSafety',
          true
        ),
        'termsOfUse',
        true
      ),
      'childSafety',
      false
    )

    expect(setNotifyAbout(draft, 'privacyPolicy', true).notifyAbout).toEqual([
      'termsOfUse',
      'privacyPolicy',
    ])
  })

  it('lists the documents changed in any locale', () => {
    const draft = draftFromLatest(Option.some(latest))
    const czechTerms: LegalDocumentsDraft = {
      ...draft,
      documents: {...draft.documents, cs: {...texts('cs'), termsOfUse: 'v2'}},
    }

    expect(changedDocuments(draft, Option.some(latest))).toEqual([])
    expect(changedDocuments(czechTerms, Option.some(latest))).toEqual([
      'termsOfUse',
    ])
  })

  it('merges uploaded translations over the draft', () => {
    const draft = withEnglishPrivacyPolicy(draftFromLatest(Option.some(latest)))
    const parsed = parseTranslationsUpload(
      upload({
        de: {...texts('de v2'), changesSummary: 'Neue Regeln'},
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
    expect(merged.changesSummary).toEqual({de: 'Neue Regeln'})
    expect(staleTranslations(merged, latest)).toEqual([
      {type: 'privacyPolicy', locales: ['cs']},
    ])
    expect(changedLocales(merged, latest)).toEqual(['de', 'en', 'fr'])
  })
})

describe('translations upload', () => {
  it.each([
    ['invalid JSON', '{"de": '],
    ['a missing document', upload({de: {termsOfUse: 'a', privacyPolicy: 'b'}})],
    ['a blank document', upload({de: {...texts('de'), childSafety: '  '}})],
    ['a misspelled field', upload({de: {...texts('de'), termsOfUze: 'a'}})],
    ['a locale that is not a code', upload({German: texts('de')})],
    ['a list instead of an object', upload([texts('de')])],
  ])('refuses %s', (_, json) => {
    const result = parseTranslationsUpload(json)

    expect(Either.isLeft(result)).toBe(true)
  })

  it('names the locale and field of each problem', () => {
    const result = parseTranslationsUpload(
      upload({
        de: {termsOfUse: 'a', privacyPolicy: 'b'},
        fr: {...texts('fr'), childSafety: ''},
      })
    )

    expect(result).toEqual(
      Either.left([
        'de.childSafety: is missing',
        'fr.childSafety: must not be empty',
      ])
    )
  })
})

describe('translation prompt', () => {
  it('detects when English documents or summary changed', () => {
    const untouched = draftFromLatest(Option.some(latest))

    expect(hasEnglishChanges(untouched, Option.some(latest))).toBe(false)
    expect(
      hasEnglishChanges(
        withEnglishPrivacyPolicy(untouched),
        Option.some(latest)
      )
    ).toBe(true)
    expect(
      hasEnglishChanges(
        {...untouched, changesSummary: {en: 'Updated privacy rules'}},
        Option.some(latest)
      )
    ).toBe(true)
    expect(
      hasEnglishChanges(
        {...untouched, changesSummary: {en: '   '}},
        Option.some(latest)
      )
    ).toBe(false)
    expect(
      hasEnglishChanges(
        {
          ...untouched,
          documents: {...untouched.documents, de: texts('de v2')},
        },
        Option.some(latest)
      )
    ).toBe(false)
    expect(
      hasEnglishChanges(draftFromLatest(Option.none()), Option.none())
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
      translationTargetLocales(draftFromLatest(Option.some(latest)))
    ).toEqual(['cs', 'de'])
    expect(translationTargetLocales(draftFromLatest(Option.none()))).toEqual(
      DEFAULT_TARGET_LOCALES
    )
  })

  it('builds an agent-agnostic prompt asking for the subagent model, with English markdown and Downloads output', () => {
    const draft = withEnglishPrivacyPolicy(draftFromLatest(Option.some(latest)))
    const prompt = buildTranslationPrompt(draft)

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
    expect(prompt).toContain('omit `changesSummary`')
    expect(prompt).not.toContain('### What changed')
  })

  it('includes changesSummary when English summary is provided', () => {
    const draft: LegalDocumentsDraft = {
      ...draftFromLatest(Option.some(latest)),
      changesSummary: {en: '  Clarified [fees](https://vexl.it).  '},
    }
    const prompt = buildTranslationPrompt(draft)

    expect(prompt).toContain('"changesSummary": "<translated summary>"')
    expect(prompt).toContain('### What changed (`changesSummary`)')
    expect(prompt).toContain('Clarified [fees](https://vexl.it).')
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
    const prompt = buildTranslationPrompt(draft)

    expect(prompt).toContain(
      '````markdown\nBefore\n```\ncode\n```\nAfter\n````'
    )
  })
})
