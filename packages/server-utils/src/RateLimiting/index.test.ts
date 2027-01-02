import {
  HttpApi,
  HttpApiBuilder,
  HttpApiClient,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpClient,
  HttpClientRequest,
} from '@effect/platform'
import * as NodeHttpServer from '@effect/platform-node/NodeHttpServer'
import {RateLimitedError} from '@vexl-next/domain/src/general/commonErrors'
import {MaxExpectedDailyCall} from '@vexl-next/rest-api/src/MaxExpectedDailyCountAnnotation'
import {RateLimitingMiddleware} from '@vexl-next/rest-api/src/rateLimititing'
import {Effect, Layer} from 'effect/index'
import {expectErrorResponse} from '../tests/expectErrorResponse'
import {mockedRateLimitingLayer} from '../tests/mockedRateLimitingLayer'
import {rateLimitingMiddlewareLayer} from './rateLimitngMiddlewareLayer'

const TestEndpoint = HttpApiEndpoint.post(
  'testEndpoint',
  '/api/v1/test'
).annotate(MaxExpectedDailyCall, 3)

const TestGroup = HttpApiGroup.make('testGroup', {topLevel: true}).add(
  TestEndpoint
)
const TestApiSpecification = HttpApi.make('Test API').add(
  TestGroup.middlewareEndpoints(RateLimitingMiddleware)
)

const ApiLive = HttpApiBuilder.api(TestApiSpecification).pipe(
  Layer.provide(
    HttpApiBuilder.group(TestApiSpecification, 'testGroup', (h) =>
      h.handle('testEndpoint', () => Effect.void)
    )
  ),
  Layer.provide(rateLimitingMiddlewareLayer(TestApiSpecification))
)

const TestServerLive = HttpApiBuilder.serve().pipe(
  Layer.provide(ApiLive),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(mockedRateLimitingLayer)
)

const call = (
  path: string
): Effect.Effect<void, unknown, HttpClient.HttpClient> =>
  HttpApiClient.make(TestApiSpecification, {
    transformClient: HttpClient.mapRequestInput((request) =>
      request.pipe(
        HttpClientRequest.setUrl(path),
        HttpClientRequest.setHeader('cf-connecting-ip', '0.0.0.0')
      )
    ),
  }).pipe(Effect.flatMap((client) => client.testEndpoint()))

describe('Rate Limiting Middleware', () => {
  it('counts requests to the same matched endpoint together', async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* call(TestEndpoint.path)
        yield* call(TestEndpoint.path + '?nonce=1')
        yield* call(TestEndpoint.path.toUpperCase())
        const result = yield* Effect.either(call(TestEndpoint.path))

        expectErrorResponse(RateLimitedError)(result)
      }).pipe(Effect.provide(TestServerLive))
    )
  })
})
