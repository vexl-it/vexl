import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {type LegalDocumentsUpdateNotice} from '@vexl-next/rest-api/src/services/content/contracts'
import {Option, Schema} from 'effect'
import {createStore} from 'jotai'
import {storage} from '../utils/mmkv/effectMmkv'
import {
  acceptLegalDocumentsAtLoginActionAtom,
  acknowledgeLegalDocumentsUpdateActionAtom,
  lastSeenLegalDocumentsUpdateAtom,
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

const notice = (value: number): LegalDocumentsUpdateNotice => ({
  publishedAt: publishedAt(value),
  title: `Title ${value}`,
  description: `Description ${value}`,
  leftButton: Option.none(),
  rightButton: Option.none(),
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

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [notice(3)])

    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(
      Option.some(notice(3))
    )
  })

  it('adopts the newest notice silently right after login', () => {
    const store = createStore()
    store.set(acceptLegalDocumentsAtLoginActionAtom)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(3),
      notice(2),
    ])

    expect(store.get(lastSeenLegalDocumentsUpdateAtom).publishedAt).toBe(3)
    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(Option.none())
  })

  it('stores a baseline for an empty list so a later notice shows the banner', () => {
    const store = storeWithLastSeen(undefined)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [])
    expect(store.get(lastSeenLegalDocumentsUpdateAtom).publishedAt).toBe(0)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [notice(5)])
    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(
      Option.some(notice(5))
    )
  })

  it('shows the newest pending notice', () => {
    const store = storeWithLastSeen(2)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(3),
      notice(4),
      notice(2),
    ])

    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(
      Option.some(notice(4))
    )
  })

  it('does not show notices that were already seen', () => {
    const store = storeWithLastSeen(2)

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [notice(2)])

    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(Option.none())
  })

  it('hides the banner once acknowledged', () => {
    const store = storeWithLastSeen(1)
    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(3),
      notice(2),
    ])

    store.set(acknowledgeLegalDocumentsUpdateActionAtom)

    expect(store.get(lastSeenLegalDocumentsUpdateAtom).publishedAt).toBe(3)
    expect(store.get(legalDocumentsUpdateToShowAtom)).toEqual(Option.none())
  })

  it('saves every change to storage right away, so a remount reads it', () => {
    const store = createStore()
    const stored = (): unknown =>
      JSON.parse(
        storage._storage.getString('lastSeenLegalDocumentsUpdate') ?? 'null'
      )

    store.set(acceptLegalDocumentsAtLoginActionAtom)
    expect(stored()).toEqual({})

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [notice(3)])
    expect(stored()).toEqual({publishedAt: 3})

    store.set(receiveLegalDocumentsUpdateNoticesActionAtom, [
      notice(5),
      notice(3),
    ])
    store.set(acknowledgeLegalDocumentsUpdateActionAtom)
    expect(stored()).toEqual({publishedAt: 5})
  })
})
