import {
  LegalDocumentsVersion,
  type LegalDocuments,
} from '@vexl-next/domain/src/general/legalDocuments'
import {Either, Option, Record, Schema} from 'effect'
import {
  applyTranslationsUpload,
  changedDocuments,
  changedLocales,
  draftFromLatest,
  parseTranslationsUpload,
  setNotifyAbout,
  staleTranslations,
  toVersionInput,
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
