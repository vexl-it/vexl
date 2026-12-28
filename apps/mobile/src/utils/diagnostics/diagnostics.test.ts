import {decapsulateRequest} from '@vexl-next/cryptography/src/operations/ohttp'
import {OhttpGatewaySecret} from '@vexl-next/cryptography/src/operations/ohttp.brand'
import {Effect, Either, Option} from 'effect'
import {requireOptionalNativeModule} from 'expo'
import {createStore, getDefaultStore} from 'jotai'
import reportError, {onReportedError, reportErrorE} from '../reportError'
import {
  markCrashPresented,
  pendingReportAtom,
  startDiagnostics,
} from './capture'
import {askAboutErrorsAtom, sendReportAtom, startErrorPrompts} from './prompt'
import {positions} from './stack'

jest.mock('expo/fetch', () => ({fetch: jest.fn()}))
jest.mock('../../api', () => ({
  sessionCountryPrefixAtom: jest
    .requireActual('jotai')
    .atom(jest.requireActual('effect').Option.some(420)),
}))
jest.mock('../preferences', () => ({
  preferencesAtom: Object.assign(jest.requireActual('jotai').atom({}), {
    flushNow: jest.fn(),
  }),
}))
jest.mock('../environment', () => ({version: '26.12.3', platform: 'IOS'}))
jest.mock('expo-device', () => ({modelId: 'iPhone15,4', osVersion: '18.2'}))
jest.mock('expo', () => ({requireOptionalNativeModule: jest.fn()}))
jest.mock('../mmkv/effectMmkv', () => ({
  storage: {
    setJSON: jest.fn(),
    getVerified: jest.fn(() =>
      jest.requireActual('effect').Either.left('unavailable')
    ),
    _storage: {remove: jest.fn()},
  },
}))
jest.mock('../analytics/relayConfig', () => ({
  diagnosticRelayAtom: jest.requireActual('jotai').atom(
    jest.requireActual('effect').Option.some({
      relayUrls: ['https://relay.test/diagnostics'],
      gatewayKeyConfig:
        'CQAgphsQGbIEJaMHeIr1uINo4p3TFzLtJt8uSZdfIFOf5msABAABAAM=',
    })
  ),
}))

const sensitive = new Error('private')
sensitive.stack =
  'Error: private\n    at private (address at https://private.test/?token=private:1:1234)\n    at secret (native)\n    at anonymous (InternalBytecode.js:1:42)'
const extras = {
  get secret(): never {
    throw new Error('must never read extras')
  },
}

afterEach(() => {
  onReportedError(undefined)
  getDefaultStore().set(pendingReportAtom, null)
  globalThis.RN$registerExceptionListener = undefined
  globalThis.RN$useAlwaysAvailableJSErrorHandling = undefined
  jest.clearAllMocks()
})
it('only sends the exact reviewed fields after explicit approval, even with arbitrary caller data', async () => {
  const store = createStore()
  const {fetch: fetchMock} = jest.requireMock<{fetch: jest.Mock}>('expo/fetch')
  fetchMock.mockResolvedValue(
    new Response(null, {
      status: 200,
      headers: {'content-type': 'message/ohttp-res'},
    })
  )
  startErrorPrompts(store)
  reportError('error', sensitive, extras)
  expect(store.get(pendingReportAtom)).toBeNull()
  store.set(askAboutErrorsAtom, true)
  reportError('info', sensitive)
  Effect.runSync(reportErrorE('warn', sensitive, extras))
  expect(store.get(pendingReportAtom)).toBeNull()
  Effect.runSync(reportErrorE('error', sensitive, extras))
  const report = Option.getOrThrow(
    Option.fromNullable(store.get(pendingReportAtom))
  )
  expect(report).toEqual({
    diagnostic: 1,
    platform: 'IOS',
    os: '18.2',
    version: '26.12.3',
    model: 'iPhone15,4',
    prefix: 420,
    stack: {kind: 'handled', severity: 'error', frames: ['js:1:1234']},
  })
  expect(fetchMock).not.toHaveBeenCalled()
  expect(await Effect.runPromise(store.set(sendReportAtom, report))).toBe(true)
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('https://relay.test/diagnostics')
  expect(init.headers).toEqual({'content-type': 'message/ohttp-req'})
  expect(init.credentials).toBe('omit')
  expect(init.redirect).toBe('error')
  const plaintext = await Effect.runPromise(
    decapsulateRequest({
      gatewaySecrets: [
        OhttpGatewaySecret.make('CeylOk9mbEW54Sy1C0iAeeBZDmmbGeGrrRoedpa+0yIH'),
      ],
      request: init.body,
    })
  )
  expect(plaintext.byteLength).toBe(4096)
  expect(JSON.parse(new TextDecoder().decode(plaintext))).toEqual(report)
  store.set(askAboutErrorsAtom, false)
  expect(store.get(pendingReportAtom)).toBeNull()
  expect(await Effect.runPromise(store.set(sendReportAtom, report))).toBe(false)
  store.set(askAboutErrorsAtom, true)
  reportError('fatal', sensitive)
  expect(store.get(pendingReportAtom)).toBeNull()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
it('saves only fatal JS positions and stages them on the next launch', () => {
  const {storage} = jest.requireMock('../mmkv/effectMmkv')
  const write = jest.fn()
  storage.setJSON.mockReturnValue(write)
  const register = jest.fn()
  globalThis.RN$registerExceptionListener = register
  globalThis.RN$useAlwaysAvailableJSErrorHandling = true
  startDiagnostics()
  const handler = register.mock.calls[0][0]
  const stack = [{lineNumber: 1, column: 321, file: 'private'}]
  handler({isFatal: false, stack})
  expect(storage.setJSON).not.toHaveBeenCalled()
  handler({isFatal: true, stack})
  const [key] = storage.setJSON.mock.calls[0]
  const [crash] = write.mock.calls[0]
  expect(crash.stack).toEqual({
    kind: 'javascript',
    severity: 'fatal',
    frames: ['js:1:321'],
  })
  expect(JSON.stringify(crash)).not.toContain('private')
  storage.getVerified.mockReturnValueOnce(Either.right(crash))
  startDiagnostics()
  expect(getDefaultStore().get(pendingReportAtom)).toEqual(crash)
  expect(storage._storage.remove).not.toHaveBeenCalled()
  markCrashPresented()
  expect(storage._storage.remove).toHaveBeenCalledWith(key)
  expect(positions('error\n    at fn (bundle:2:5)')).toEqual(['js:2:4'])
})

it('preserves the original ErrorUtils handler and saves only fatal positions', () => {
  const {storage} = jest.requireMock('../mmkv/effectMmkv')
  const write = jest.fn()
  storage.setJSON.mockReturnValue(write)
  const original = ErrorUtils.getGlobalHandler()
  const next = jest.fn()
  ErrorUtils.setGlobalHandler(next)
  try {
    startDiagnostics()
    const handler = ErrorUtils.getGlobalHandler()
    handler(sensitive, false)
    expect(write).not.toHaveBeenCalled()
    handler(sensitive, true)
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        stack: {kind: 'javascript', severity: 'fatal', frames: ['js:1:1234']},
      })
    )
    expect(next.mock.calls).toEqual([
      [sensitive, false],
      [sensitive, true],
    ])
  } finally {
    ErrorUtils.setGlobalHandler(original)
  }
})

it('keeps valid native frames in memory despite a malformed frame and unavailable storage', async () => {
  const {storage} = jest.requireMock('../mmkv/effectMmkv')
  const write = jest.fn(() => {
    throw new Error('unavailable')
  })
  storage.setJSON.mockReturnValueOnce(write)
  const good = 'jvm:example.App.render:7'
  const takeCrash = async (): Promise<string[]> => ['private', good]
  jest.mocked(requireOptionalNativeModule).mockReturnValueOnce({takeCrash})
  startDiagnostics()
  await Promise.resolve()
  expect(getDefaultStore().get(pendingReportAtom)?.stack).toEqual({
    kind: 'native',
    frames: [good],
  })
  expect(write).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(write.mock.calls)).not.toContain('private')
})
