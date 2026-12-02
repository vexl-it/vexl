import {Effect} from 'effect'
import {atom, createStore, type Getter} from 'jotai'
import {refreshUserOnAnalyticsConsentChange} from './refreshUserOnAnalyticsConsentChange'

const mockRefreshUser = jest.fn((_store: unknown) => Effect.void)
const mockIsLoggedInAtom = atom(true)
const mockAnalyticsConsentAtom = atom<'granted' | 'denied' | undefined>(
  undefined
)

jest.mock('./refreshUserOnContactServiceInAppBackgroundTask', () => ({
  refreshUserOnContactService: (store: unknown) => mockRefreshUser(store),
}))

jest.mock('./session', () => {
  const {atom} = jest.requireActual('jotai')
  return {userLoggedInAtom: atom((get: Getter) => get(mockIsLoggedInAtom))}
})

jest.mock('../utils/analytics/atoms', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    analyticsConsentAtom: atom((get: Getter) => get(mockAnalyticsConsentAtom)),
  }
})

describe('refreshUserOnAnalyticsConsentChange', () => {
  beforeEach(() => {
    mockRefreshUser.mockClear()
  })

  it('refreshes the user on every opt in and opt out while logged in', () => {
    const store = createStore()
    refreshUserOnAnalyticsConsentChange(store)

    store.set(mockAnalyticsConsentAtom, 'granted')
    store.set(mockAnalyticsConsentAtom, 'denied')

    expect(mockRefreshUser).toHaveBeenCalledTimes(2)
    expect(mockRefreshUser).toHaveBeenCalledWith(store)
  })

  it('refreshes the user when declining the first consent prompt', () => {
    const store = createStore()
    refreshUserOnAnalyticsConsentChange(store)

    store.set(mockAnalyticsConsentAtom, 'denied')

    expect(mockRefreshUser).toHaveBeenCalledTimes(1)
  })

  it('does not refresh when the consent stays the same', () => {
    const store = createStore()
    store.set(mockAnalyticsConsentAtom, 'denied')
    refreshUserOnAnalyticsConsentChange(store)

    store.set(mockAnalyticsConsentAtom, 'denied')

    expect(mockRefreshUser).not.toHaveBeenCalled()
  })

  it('leaves the refresh to login when consent changes while logged out', () => {
    const store = createStore()
    store.set(mockIsLoggedInAtom, false)
    refreshUserOnAnalyticsConsentChange(store)

    store.set(mockAnalyticsConsentAtom, 'granted')

    expect(mockRefreshUser).not.toHaveBeenCalled()
  })

  it('stops refreshing after unsubscribe', () => {
    const store = createStore()
    const unsubscribe = refreshUserOnAnalyticsConsentChange(store)
    unsubscribe()

    store.set(mockAnalyticsConsentAtom, 'granted')

    expect(mockRefreshUser).not.toHaveBeenCalled()
  })
})
