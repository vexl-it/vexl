import Prelude from '@prelude.so/sdk'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {type UnableToSendVerificationSmsError} from '@vexl-next/rest-api/src/services/user/contracts'
import {type MetricsMessage} from '@vexl-next/server-utils/src/metrics/domain'
import {MetricsClientService} from '@vexl-next/server-utils/src/metrics/MetricsClientService'
import {RedisConnectionService} from '@vexl-next/server-utils/src/RedisConnection'
import {Array, ConfigProvider, Effect, Schema, type Either} from 'effect'
import Redis from 'ioredis'
import {randomUUID} from 'node:crypto'
import {PreludeService, type PreludeOperations} from '../utils/prelude'
import {SmsVerificationSid} from '../utils/SmsVerificationSid.brand'

const phone = Schema.decodeSync(E164PhoneNumber)('+442079460000')
const alternate = Schema.decodeSync(E164PhoneNumber)('+4402079460000')
const other = Schema.decodeSync(E164PhoneNumber)('+12025550123')
const headers = Schema.decodeSync(CommonHeaders)({
  'user-agent': 'Vexl/2 (1.0.0) IOS',
  'cf-connecting-ip': '192.0.2.1',
  'vexl-app-meta': JSON.stringify({
    platform: 'IOS',
    versionCode: 2,
    semver: '1.0.0',
    appSource: 'test',
    language: 'en',
    isDeveloper: false,
    deviceModel: 'test',
    osVersion: '1',
  }),
})
const suspicious = {status: 'blocked', reason: 'suspicious'}
const success = {status: 'success'}
const redis = new Redis({
  host: '127.0.0.1',
  port: 16379,
  maxRetriesPerRequest: 1,
})
const replica = redis.duplicate()
const reportMetric = jest.fn((_message: MetricsMessage) => Effect.void)
const request = jest.spyOn(Prelude.prototype, 'fetchWithTimeout')
let first: PreludeOperations
let second: PreludeOperations
let prefix: string

beforeEach(async () => {
  prefix = 'test_' + randomUUID().replaceAll('-', '')
  request.mockReset().mockImplementation(async () => Response.json(success))
  reportMetric.mockClear()
  const provider = ConfigProvider.fromMap(
    new Map([
      ['SECRET_VERIFICATION_HMAC_KEY', randomUUID()],
      ['REDIS_NAMESPACE_PREFIX', prefix],
      ['PRELUDE_API_TOKEN', 'synthetic'],
      ['NODE_ENV', 'test'],
    ])
  )
  const build = async (client: Redis): Promise<PreludeOperations> =>
    await Effect.runPromise(
      PreludeService.pipe(
        Effect.provide(PreludeService.Live),
        Effect.provideService(RedisConnectionService, client),
        Effect.provideService(MetricsClientService, {reportMetric}),
        Effect.withConfigProvider(provider)
      )
    )
  first = await build(redis)
  second = await build(replica)
})

afterAll(() => {
  request.mockRestore()
  redis.disconnect()
  replica.disconnect()
})

const create = async (
  client = first,
  destination = phone
): Promise<
  Either.Either<SmsVerificationSid, UnableToSendVerificationSmsError>
> =>
  await Effect.runPromise(
    Effect.either(client.createVerification(destination, headers))
  )

const denied = {_tag: 'Left', left: {reason: 'MaxAttemptsReached', status: 400}}

const outcomes = (): unknown[] =>
  Array.map(reportMetric.mock.calls, ([message]) => {
    expect(message.name).toBe('VERIFICATION_CREATE')
    expect(Object.keys(message.attributes ?? {})).toEqual(['outcome'])
    return message.attributes?.outcome
  })

const currentKey = async (): Promise<string> => {
  const keys = await redis.keys(`${prefix}:*}`)
  expect(keys).toHaveLength(1)
  expect(keys[0]).toMatch(/:verification:\{[a-f0-9]{64}\}$/)
  return keys[0]
}

const holdRequest = (): {
  started: Promise<undefined>
  finish: (response: Response) => void
} => {
  const started = Promise.withResolvers<undefined>()
  const pending = Promise.withResolvers<Response>()
  request.mockImplementationOnce(async () => {
    started.resolve(undefined)
    return await pending.promise
  })
  return {started: started.promise, finish: pending.resolve}
}

it('admits only one create per normalized destination across replicas, with no shared session', async () => {
  const pending = holdRequest()
  const original = create()
  await pending.started
  const key = await currentKey()
  expect(await redis.ttl(key)).toBe(30)
  const rejected = await create(second, alternate)
  expect(rejected).toMatchObject(denied)
  if (rejected._tag === 'Left') {
    expect(rejected.left.verificationId).toBeUndefined()
    expect(rejected.left.expirationAt).toBeUndefined()
  }
  expect(request).toHaveBeenCalledTimes(1)
  expect(await create(second, other)).toMatchObject({right: other})
  pending.finish(Response.json(success))
  expect(await original).toMatchObject({right: phone})
  expect(await create(second)).toMatchObject({right: phone})
  expect(await redis.exists(key)).toBe(0)
  expect(outcomes()).toEqual(['in_flight', 'success', 'success', 'success'])
})

it('only escalates provider fraud, never refreshes TTLs on denial, and permits code checks', async () => {
  request.mockResolvedValueOnce(Response.json(suspicious))
  expect(await create()).toMatchObject({left: {reason: 'AntiFraudBlock'}})
  const key = await currentKey()
  const history = `${key}:history`
  expect(await redis.ttl(key)).toBe(60)
  expect(await redis.ttl(history)).toBe(600)

  // Advance Redis expirations without waiting ten minutes in CI.
  await redis.pexpire(key, 5000)
  await redis.pexpire(history, 545000)
  expect(await create(second, alternate)).toMatchObject(denied)
  expect(await redis.pttl(key)).toBeLessThanOrEqual(5000)
  expect(await redis.pttl(history)).toBeLessThanOrEqual(545000)
  expect(request).toHaveBeenCalledTimes(1)
  expect(
    await Effect.runPromise(
      second.checkVerification({
        sid: Schema.decodeSync(SmsVerificationSid)(phone),
        code: '123456',
      })
    )
  ).toBe('valid')
  expect(request.mock.calls[1][0]).toContain('/verification/check')

  await redis.pexpire(key, 0)
  request.mockResolvedValueOnce(Response.json(suspicious))
  expect(await create(second)).toMatchObject({left: {reason: 'AntiFraudBlock'}})
  expect(await redis.ttl(key)).toBe(300)
  expect(await redis.ttl(history)).toBe(600)
  expect(await create()).toMatchObject(denied)

  await redis.pexpire(key, 0)
  await redis.pexpire(history, 0)
  request.mockResolvedValueOnce(Response.json(suspicious))
  expect(await create()).toMatchObject({left: {reason: 'AntiFraudBlock'}})
  expect(await redis.ttl(key)).toBe(60)
  expect(outcomes()).toEqual([
    'suspicious',
    'cooldown',
    'suspicious',
    'cooldown',
    'suspicious',
  ])
})

it('does not let a late fraud result overwrite a successor lease', async () => {
  const stale = holdRequest()
  const old = create()
  await stale.started
  const key = await currentKey()
  await redis.pexpire(key, 0)
  const active = holdRequest()
  const current = create(second)
  await active.started
  stale.finish(Response.json(suspicious))
  await old
  expect(await create()).toMatchObject(denied)
  active.finish(Response.json(success))
  await current
  expect(await redis.keys(`${prefix}:*`)).toEqual([])
})

it('leaves validation, retries, non-fraud blocks and transport failures out of fraud history', async () => {
  const invalid = Schema.decodeSync(CommonHeaders)({'user-agent': 'test'})
  expect(
    await Effect.runPromise(
      Effect.flip(first.createVerification(phone, invalid))
    )
  ).toMatchObject({reason: 'AntiFraudBlock'})
  expect(request).not.toHaveBeenCalled()
  request.mockRejectedValueOnce(new Error('offline'))
  expect(await create()).toMatchObject({left: {reason: 'Other'}})
  expect(request).toHaveBeenCalledTimes(1)
  request.mockResolvedValueOnce(
    Response.json({status: 'retry', reason: 'suspicious'})
  )
  expect(await create()).toMatchObject({left: {reason: 'Other'}})
  request.mockResolvedValueOnce(
    Response.json({status: 'blocked', reason: 'in_block_list'})
  )
  expect(await create()).toMatchObject({left: {reason: 'AntiFraudBlock'}})
  request.mockResolvedValueOnce(
    Response.json({status: 'blocked', reason: 'repeated_attempts'})
  )
  expect(await create()).toMatchObject(denied)
  expect(await create()).toMatchObject({right: phone})
  expect(await redis.keys(`${prefix}:*`)).toEqual([])
  expect(outcomes()).toEqual([
    'provider_error',
    'retry',
    'in_block_list',
    'repeated_attempts',
    'success',
  ])
})

it('fails closed when admission is unavailable and recovers on the next request', async () => {
  const failure = jest
    .spyOn(redis, 'eval')
    .mockRejectedValueOnce(new Error('offline'))
  expect(await create()).toMatchObject(denied)
  expect(request).not.toHaveBeenCalled()
  failure.mockRestore()
  expect(await create()).toMatchObject({right: phone})
  expect(outcomes()).toEqual(['guard_error', 'success'])
})

it('finishes a paid request after the caller disconnects and records its fraud decision', async () => {
  const pending = holdRequest()
  const controller = new AbortController()
  const original = Effect.runPromiseExit(
    first.createVerification(phone, headers),
    {signal: controller.signal}
  )
  await pending.started
  controller.abort()
  expect(await create(second)).toMatchObject(denied)
  pending.finish(Response.json(suspicious))
  await original
  expect(await create(second)).toMatchObject(denied)
  expect(request).toHaveBeenCalledTimes(1)
  expect(outcomes()).toEqual(['in_flight', 'suspicious', 'cooldown'])
})
