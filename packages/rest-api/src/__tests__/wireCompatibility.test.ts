import {HttpApiBuilder, HttpServer} from '@effect/platform'
import {RpcSerialization, RpcServer} from '@effect/rpc'
import {Array, Effect, Layer, Option, Schema, Stream} from 'effect'
import {RateLimitingMiddleware} from '../rateLimititing'
import {GetExchangeRateError} from '../services/btcExchangeRate/contracts'
import {BtcExchangeRateApiSpecification} from '../services/btcExchangeRate/specification'
import {
  KickedOutDueToAnotherConnectionToTheSameTokenError,
  NotificationStreamMessage,
  Rpcs,
} from '../services/notification/Rpcs'

describe('Effect v3 notification stream NDJSON frames over HTTP', () => {
  const request = {
    _tag: 'Request',
    id: '0',
    tag: 'listenToNotifications',
    headers: [],
    payload: {
      version: 260800100,
      platform: 'ANDROID',
      notificationToken: 'vexl_nt_secret_fixture',
    },
  }
  const oldNotice = {
    _tag: 'UserInactivityNoticeMessage',
    trackingId: 'fixture',
    sentAt: 123,
  }
  const {handler, dispose} = RpcServer.toWebHandler(Rpcs, {
    layer: Layer.mergeAll(
      HttpServer.layerContext,
      RpcSerialization.layerNdjson,
      Rpcs.toLayer({
        listenToNotifications: ({connectionKind}) =>
          connectionKind === 'foreground'
            ? Stream.succeed(
                Schema.decodeUnknownSync(NotificationStreamMessage)(oldNotice)
              )
            : Stream.fail(
                new KickedOutDueToAnotherConnectionToTheSameTokenError()
              ),
      })
    ),
  })
  afterAll(dispose)

  async function frames(payload: object): Promise<readonly unknown[]> {
    const response = await handler(
      new Request('http://localhost/rpc', {
        method: 'POST',
        body: JSON.stringify({...request, payload}) + '\n',
      })
    )
    const body = await response.text()
    expect(body.endsWith('\n')).toBe(true)
    return Array.map(body.trimEnd().split('\n'), (line): unknown =>
      JSON.parse(line)
    )
  }

  it('defaults older requests to foreground and emits the original chunk and successful exit', async () => {
    expect(await frames(request.payload)).toEqual([
      {
        _tag: 'Chunk',
        requestId: '0',
        values: [{...oldNotice, variant: 'FIRST'}],
      },
      {_tag: 'Exit', requestId: '0', exit: {_tag: 'Success'}},
    ])
  })

  it('accepts the native Android background payload and preserves the tagged failure exit', async () => {
    expect(
      await frames({...request.payload, connectionKind: 'background'})
    ).toEqual([
      {
        _tag: 'Exit',
        requestId: '0',
        exit: {
          _tag: 'Failure',
          cause: {
            _tag: 'Fail',
            error: {_tag: 'KickedOutDueToAnotherConnectionToTheSameTokenError'},
          },
        },
      },
    ])
  })
})

describe('Effect v3 exchange rate HTTP wire compatibility', () => {
  const group = HttpApiBuilder.group(
    BtcExchangeRateApiSpecification,
    'root',
    (handlers) =>
      handlers.handle('getExchangeRate', ({urlParams}) =>
        urlParams.currency === 'EUR'
          ? Effect.succeed({BTC: 42, lastUpdatedAt: Option.none()})
          : Effect.fail(
              new GetExchangeRateError({reason: 'YadioError', status: 502})
            )
      )
  )
  const {handler, dispose} = HttpApiBuilder.toWebHandler(
    HttpApiBuilder.api(BtcExchangeRateApiSpecification).pipe(
      Layer.provide(group),
      Layer.provide(Layer.succeed(RateLimitingMiddleware, Effect.void)),
      Layer.merge(HttpServer.layerContext)
    )
  )
  afterAll(dispose)

  it('normalizes lowercase query values and omits the absent timestamp', async () => {
    const response = await handler(
      new Request('http://localhost/btc-rate?currency=eur')
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({BTC: 42})
  })

  it('keeps the upstream error status and body', async () => {
    const response = await handler(
      new Request('http://localhost/btc-rate?currency=USD')
    )
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({
      _tag: 'GetExchangeRateError',
      reason: 'YadioError',
      status: 502,
    })
  })
})
