import {type LegalDocumentType} from '@vexl-next/domain/src/general/legalDocuments'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {type LegalDocumentsUpdateNotice} from '@vexl-next/rest-api/src/services/content/contracts'
import {type Array, Option, Schema} from 'effect'
import {createStore} from 'jotai'
import {storage} from '../utils/mmkv/effectMmkv'
import {
  acceptLegalDocumentsAtLoginActionAtom,
  acknowledgeLegalDocumentsUpdateActionAtom,
  lastSeenLegalDocumentsUpdateAtom,
  legalDocumentsUpdateTitleKey,
  legalDocumentsUpdateToShowAtom,
  receiveLegalDocumentsUpdateNoticesActionAtom,
} from './legalDocumentsUpdate'

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}))

jest.mock('react-native-mmkv')

const publishedAt = (value: number): UnixMilliseconds =>
  Schema.decodeSync(UnixMilliseconds)(value)

const notice = (
  value: number,
  documents: Array.NonEmptyReadonlyArray<LegalDocumentType>,
  changesSummary?: string
): LegalDocumentsUpdateNotice => ({
  publishedAt: publishedAt(value),
  documents,
  changesSummary: Option.fromNullable(changesSummary),
})

function storeWithLastSeen(
  value: number | undefined
): ReturnType<typeof createStore> {
  const store = createStore()
  store.set(lastSeenLegalDocumentsUpdateAtom, {
    publishedAt: value === undefined ? undefined : publishedAt(value),
  })
  return store
}

describe('legal documents update banner', () => {
  it('shows every notice on a device that updated without a stored value', () => {
    const store = createStore()

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(3, ['privacyPolicy']),
    ])

    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(
      Option.some({documents: ['privacyPolicy'], changesSummary: Option.none()})
    )
  })

  it('adopts the newest notice silently right after login', () => {
    const store = createStore()
    store.set(acceptLegalDocumentsAtLoginActionAtom)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(3, ['privacyPolicy']),
      notice(2, ['termsOfUse']),
    ])

    expect(store.get(lastSeenLegalDocumentsUpdateAtom).publishedAt).toBe(3)
    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(Option.none())
  })

  it('stores a baseline for an empty list so a later notice shows the banner', () => {
    const store = storeWithLastSeen(undefined)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [])
    expect(store.get(lastSeenLegalDocumentsUpdateAtom).publishedAt).toBe(0)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(5, ['termsOfUse']),
    ])
    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(
      Option.some({documents: ['termsOfUse'], changesSummary: Option.none()})
    )
  })

  it('shows a single changed document with its summary', () => {
    const store = storeWithLastSeen(1)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(2, ['privacyPolicy'], 'New analytics section'),
    ])

    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(
      Option.some({
        documents: ['privacyPolicy'],
        changesSummary: Option.some('New analytics section'),
      })
    )
  })

  it('joins the documents of all pending notices in tab order', () => {
    const store = storeWithLastSeen(2)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(4, ['childSafety']),
      notice(3, ['privacyPolicy', 'childSafety'], 'Older summary'),
      notice(2, ['termsOfUse']),
    ])

    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(
      Option.some({
        documents: ['privacyPolicy', 'childSafety'],
        changesSummary: Option.none(),
      })
    )
  })

  it('does not show notices that were already seen', () => {
    const store = storeWithLastSeen(2)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(2, ['termsOfUse']),
    ])

    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(Option.none())
  })

  it('hides the banner once acknowledged', () => {
    const store = storeWithLastSeen(1)
    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(3, ['termsOfUse']),
      notice(2, ['privacyPolicy']),
    ])

    store.set(acknowledgeLegalDocumentsUpdateActionAtom)

    expect(store.get(lastSeenLegalDocumentsUpdateAtom).publishedAt).toBe(3)
    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(Option.none())
  })

  it('names the only changed document in the title', () => {
    expect(
      legalDocumentsUpdateTitleKey({
        documents: ['childSafety'],
        changesSummary: Option.none(),
      })
    ).toBe('marketplace.legalDocumentsUpdateSuggestion.titleChildSafety')
  })

  it.each([
    [
      ['termsOfUse', 'privacyPolicy'],
      'marketplace.legalDocumentsUpdateSuggestion.titleTermsOfUseAndPrivacyPolicy',
    ],
    [
      ['termsOfUse', 'childSafety'],
      'marketplace.legalDocumentsUpdateSuggestion.titleTermsOfUseAndChildSafety',
    ],
    [
      ['privacyPolicy', 'childSafety'],
      'marketplace.legalDocumentsUpdateSuggestion.titlePrivacyPolicyAndChildSafety',
    ],
    [
      ['termsOfUse', 'privacyPolicy', 'childSafety'],
      'marketplace.legalDocumentsUpdateSuggestion.titleSeveralDocuments',
    ],
  ] satisfies Array<[Array.NonEmptyReadonlyArray<LegalDocumentType>, string]>)(
    'names the changed documents %j in the title',
    (documents, title) => {
      expect(
        legalDocumentsUpdateTitleKey({documents, changesSummary: Option.none()})
      ).toBe(title)
    }
  )
  it('saves every change to storage right away, so a remount reads it', () => {
    const store = createStore()
    const stored = (): unknown =>
      JSON.parse(
        storage._storage.getString('lastSeenLegalDocumentsUpdate') ?? 'null'
      )

    store.set(acceptLegalDocumentsAtLoginActionAtom)
    expect(stored()).toEqual({})

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(3, ['privacyPolicy']),
    ])
    expect(stored()).toEqual({publishedAt: 3})

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(5, ['termsOfUse']),
      notice(3, ['privacyPolicy']),
    ])
    store.set(acknowledgeLegalDocumentsUpdateActionAtom)
    expect(stored()).toEqual({publishedAt: 5})
  })
})
