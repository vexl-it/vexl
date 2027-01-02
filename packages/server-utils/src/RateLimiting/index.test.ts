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
import {
  ConfigProvider,
  Effect,
  Layer,
  Metric,
  TestClock,
  TestContext,
} from 'effect/index'
import Redis from 'ioredis'
import {randomBytes} from 'node:crypto'
import {RateLimitingService} from '.'
import {RedisConnectionService} from '../RedisConnection'
import {expectErrorResponse} from '../tests/expectErrorResponse'
import {mockedRateLimitingLayer} from '../tests/mockedRateLimitingLayer'
import {rateLimitingMiddlewareLayer} from './rateLimitngMiddlewareLayer'
import {makeEndpointLimitLookup} from './utils'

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
  Layer.provideMerge(NodeHttpServer.layerTest)
)

const call = (
  path: string,
  client = 'visitor'
): Effect.Effect<void, unknown, HttpClient.HttpClient> =>
  HttpApiClient.make(TestApiSpecification, {
    transformClient: HttpClient.mapRequestInput((request) =>
      request.pipe(
        HttpClientRequest.setUrl(path),
        HttpClientRequest.setHeader('cf-connecting-ip', client)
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
      }).pipe(
        Effect.provide(TestServerLive),
        Effect.provide(mockedRateLimitingLayer)
      )
    )
  })

  it('keeps visitor addresses out of Redis commands and honors plaintext allowlist entries', async () => {
    const redis = new Redis({lazyConnect: true})
    let counters = 0
    jest
      .spyOn(redis, 'sendCommand')
      .mockImplementation(async ({name, args}) => {
        expect(
          args.some((arg) => String(arg).includes('synthetic-visitor'))
        ).toBe(false)
        if (name === 'smembers') return ['allowed-client']
        if (name === 'time') return ['1000', '0']
        if (name === 'evalsha') {
          counters++
          return [1, 1, 0, 0]
        }
        throw new Error('Unexpected Redis command')
      })
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* call(TestEndpoint.path, 'allowed-client')
        expect(counters).toBe(0)
        yield* call(TestEndpoint.path, 'synthetic-visitor')
        expect(counters).toBe(1)
      }).pipe(
        Effect.provide(TestServerLive),
        Effect.provide(RateLimitingService.Live),
        Effect.provideService(RedisConnectionService, redis),
        Effect.withConfigProvider(
          ConfigProvider.fromMap(
            new Map([
              ['SERVICE_NAME', 'test'],
              ['SECRET_SERVER_HMAC_KEY', randomBytes(32).toString('base64')],
            ])
          )
        )
      )
    )
  })
})

it('uses the method and matched path for every counter', async () => {
  const read = HttpApiEndpoint.get('read', '/shared').annotate(
    MaxExpectedDailyCall,
    1
  )
  const write = HttpApiEndpoint.post('write', '/shared').annotate(
    MaxExpectedDailyCall,
    2
  )
  const api = HttpApi.make('Shared paths').add(TestGroup.add(read).add(write))
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const lookup = yield* makeEndpointLimitLookup(api, 1, 'Test')
        expect(lookup(TestEndpoint)?.bucket).toBe(`POST ${TestEndpoint.path}`)
        expect(lookup(read)?.bucket).toBe('GET /shared')
        expect(lookup(write)?.bucket).toBe('POST /shared')
      })
    )
  )
})

it('publishes the highest usage per minute and resets after an idle minute', async () => {
  await Effect.runPromise(
    Effect.gen(function* () {
      const lookup = yield* makeEndpointLimitLookup(
        TestApiSpecification,
        1,
        'Peak test'
      )
      const policy = lookup(TestEndpoint)
      if (!policy) throw new Error('Missing test endpoint')
      const peak = Metric.gauge('rate_limit_peak_usage').pipe(
        Metric.tagged('rate_limit_service', 'Peak test'),
        Metric.tagged('operation', TestEndpoint.name),
        Metric.tagged('method', TestEndpoint.method),
        Metric.tagged('route', TestEndpoint.path),
        Metric.tagged('limit', String(policy.limit))
      )
      yield* policy.report({allowed: true, currentCallCount: 2})
      yield* policy.report({allowed: true, currentCallCount: 1})
      yield* TestClock.adjust('1 minute')
      expect((yield* Metric.value(peak)).value).toBe(2)
      yield* TestClock.adjust('1 minute')
      expect((yield* Metric.value(peak)).value).toBe(0)
    }).pipe(Effect.scoped, Effect.provide(TestContext.TestContext))
  )
})
