import {AnalyticsStateUpsert} from '@vexl-next/analytics-definitions/src/core'
import {decapsulateRequest} from '@vexl-next/cryptography/src/operations/ohttp'
import {OhttpGatewaySecret} from '@vexl-next/cryptography/src/operations/ohttp.brand'
import {Effect, Option, Schema} from 'effect'
import {getDefaultStore} from 'jotai'
import {version} from '../environment'
import {
  AnalyticsUploadError,
  isRejectedByGateway,
  uploadAnalyticsStateAtom,
} from './relay'

// Test-only key pair, key id 9
const gatewaySecret = OhttpGatewaySecret.make(
  'CeylOk9mbEW54Sy1C0iAeeBZDmmbGeGrrRoedpa+0yIH'
)

jest.mock('expo/fetch', () => ({fetch: jest.fn()}))
jest.mock('../../api', () => ({
  platform: 'IOS',
  sessionCountryPrefixAtom: jest
    .requireActual('jotai')
    .atom(jest.requireActual('effect').Option.some(420)),
}))

jest.mock('./relayConfig', () => ({
  analyticsRelayAtom: jest.requireActual('jotai').atom(
    jest.requireActual('effect').Option.some({
      relayUrls: ['http://relay.test/vexl-analytics'],
      gatewayKeyConfig:
        'CQAgphsQGbIEJaMHeIr1uINo4p3TFzLtJt8uSZdfIFOf5msABAABAAM=',
    })
  ),
}))

const state = Schema.decodeSync(AnalyticsStateUpsert)({
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'journey',
  name: 'testJourney',
  schemaVersion: 1,
  revision: 0,
  startDay: '2026-09-21',
  updatedDay: '2026-09-21',
  payload: {step: 'opened'},
})

const {fetch: fetchMock} = jest.requireMock<{fetch: jest.Mock}>('expo/fetch')
beforeEach(() => {
  fetchMock.mockReset()
})
afterEach(() => {
  jest.useRealTimers()
})

const upload = Option.getOrThrow(
  getDefaultStore().get(uploadAnalyticsStateAtom)
)

describe('uploadAnalyticsStateAtom', () => {
  it('posts only an encrypted body and its content type to the relay', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, {
        status: 200,
        headers: {'content-type': 'message/ohttp-res'},
      })
    )

    await Effect.runPromise(upload(state))

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://relay.test/vexl-analytics')
    expect(init).toEqual({
      method: 'POST',
      headers: {'content-type': 'message/ohttp-req'},
      body: expect.any(Uint8Array),
      credentials: 'omit',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    })

    const plaintext = await Effect.runPromise(
      decapsulateRequest({gatewaySecrets: [gatewaySecret], request: init.body})
    )
    expect(JSON.parse(new TextDecoder().decode(plaintext))).toEqual({
      client: {platform: 'IOS', semver: version, prefix: 420},
      state,
    })
  })

  it('accepts an empty analytics success response without a content type', async () => {
    fetchMock.mockResolvedValue(new Response(null, {status: 200}))
    await Effect.runPromise(upload(state))
  })

  it('keeps a blocked redirect retryable without falling back to another request', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Redirect is not allowed'))

    const error = await Effect.runPromise(Effect.flip(upload(state)))
    expect(isRejectedByGateway(error)).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('fails with the response status when the relay does not accept', async () => {
    fetchMock.mockResolvedValue(new Response(null, {status: 400}))

    const error = await Effect.runPromise(Effect.flip(upload(state)))
    expect(error).toEqual(new AnalyticsUploadError({status: 400}))
  })

  it('aborts the request and stays retryable when the relay never answers', async () => {
    jest.useFakeTimers()
    const requested = new Promise<AbortSignal>((resolve) => {
      fetchMock.mockImplementation(
        async (_url, init: {signal: AbortSignal}) => {
          resolve(init.signal)
          return await new Promise<Response>(() => {})
        }
      )
    })

    const failure = Effect.runPromise(Effect.flip(upload(state)))
    const signal = await requested
    await jest.advanceTimersByTimeAsync(14_999)
    expect(signal.aborted).toBe(false)
    await jest.advanceTimersByTimeAsync(1)

    const error = await failure
    expect(error).toBeInstanceOf(AnalyticsUploadError)
    expect(isRejectedByGateway(error)).toBe(false)
    expect(signal.aborted).toBe(true)
  })
})
