import {Effect} from 'effect'
import {createStore} from 'jotai'
import checkNotificationPermissionsAndAskIfPossibleActionAtom from './checkAndAskForPermissionsActionAtom'

const mockAskAreYouSure = jest.fn()
const mockGetPermissions = jest.fn()
const mockRequestPermissions = jest.fn()

jest.mock('expo', () => ({
  PermissionStatus: {
    GRANTED: 'granted',
    UNDETERMINED: 'undetermined',
    DENIED: 'denied',
  },
}))
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: () => mockGetPermissions(),
  requestPermissionsAsync: () => mockRequestPermissions(),
}))
jest.mock('react-native-open-notification', () => ({open: jest.fn()}))
jest.mock('../../components/GlobalDialog', () => ({
  askAreYouSureActionAtom: jest
    .requireActual('jotai')
    .atom(null, () => mockAskAreYouSure()),
}))
jest.mock('../localization/I18nProvider', () => ({
  translationAtom: jest.requireActual('jotai').atom({t: (key: string) => key}),
}))

async function check(
  store = createStore()
): Promise<'granted' | 'not-asked' | 'asked' | undefined> {
  return await Effect.runPromise(
    store.set(checkNotificationPermissionsAndAskIfPossibleActionAtom)
  )
}

describe('checkNotificationPermissionsAndAskIfPossibleActionAtom', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetPermissions.mockResolvedValue({status: 'undetermined'})
    mockAskAreYouSure.mockReturnValue(Effect.succeed([]))
    mockRequestPermissions.mockResolvedValue({granted: true})
  })

  it('lets the caller continue after the user allows notifications', async () => {
    expect(await check()).toBe('asked')
    expect(mockRequestPermissions).toHaveBeenCalledTimes(1)
  })

  it('lets the caller continue after the user declines the app prompt', async () => {
    mockAskAreYouSure.mockReturnValue(Effect.fail({_tag: 'UserDeclinedError'}))

    expect(await check()).toBe('asked')
    expect(mockRequestPermissions).not.toHaveBeenCalled()
  })

  it('lets the caller continue after the user declines the system dialog', async () => {
    mockRequestPermissions.mockResolvedValue({granted: false})

    expect(await check()).toBe('asked')
  })

  it('does not ask again right after asking', async () => {
    const store = createStore()
    await check(store)

    expect(await check(store)).toBe('not-asked')
    expect(mockAskAreYouSure).toHaveBeenCalledTimes(1)
  })

  it('does not ask when notifications are already allowed', async () => {
    mockGetPermissions.mockResolvedValue({status: 'granted'})

    expect(await check()).toBe('granted')
    expect(mockAskAreYouSure).not.toHaveBeenCalled()
  })
})
