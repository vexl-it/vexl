import Prelude from '@prelude.so/sdk'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {RedisConnectionService} from '@vexl-next/server-utils/src/RedisConnection'
import {ConfigProvider, Effect, Option, Schema} from 'effect'
import Redis from 'ioredis'
import {randomBytes} from 'node:crypto'
import {PreludeService} from '../utils/prelude'
import {providerOutcome} from '../utils/verificationMetrics'

const phone = Schema.decodeSync(E164PhoneNumber)('+442079460000')
const samePhone = Schema.decodeSync(E164PhoneNumber)('+4402079460000')
const otherPhone = Schema.decodeSync(E164PhoneNumber)('+12025550123')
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

const preludeRequest = jest.spyOn(Prelude.prototype, 'fetchWithTimeout')
const respondWith = (body: object): void => {
  preludeRequest.mockImplementation(async () => Response.json(body))
}

const create = (
  number: E164PhoneNumber,
  requestHeaders = headers
): Effect.Effect<string, never, PreludeService> =>
  PreludeService.pipe(
    Effect.flatMap((prelude) =>
      prelude.createVerification(number, requestHeaders)
    ),
    Effect.match({onFailure: (e) => e.reason, onSuccess: () => 'sent'})
  )

const redis = new Redis({lazyConnect: true})
const command = jest.spyOn(redis, 'sendCommand')
const offline = async (): Promise<never> => {
  throw new Error('offline')
}

const run = async (
  program: Effect.Effect<void, never, PreludeService>
): Promise<void> => {
  await Effect.runPromise(
    program.pipe(
      Effect.provide(PreludeService.Live),
      Effect.provideService(RedisConnectionService, redis),
      Effect.withConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ['SERVICE_NAME', 'User service - test'],
            ['PRELUDE_API_TOKEN', 'test'],
            ['SECRET_SERVER_HMAC_KEY', randomBytes(32).toString('base64')],
          ])
        )
      )
    )
  )
}

beforeEach(() => {
  preludeRequest.mockReset()
  redis.status = 'ready'
  jest.spyOn(redis, 'duplicate').mockReturnValue(redis)
  const claims = new Map<string, {owner: string; expires: number}>()
  command.mockReset().mockImplementation(async ({name, args}) => {
    if (name === 'exists') return 0
    if (name === 'set') {
      const [key, owner, unit, ttl, nx] = args.map(String)
      expect([unit, nx]).toEqual(['EX', 'NX'])
      if ((claims.get(key)?.expires ?? 0) > Date.now()) return null
      claims.set(key, {owner, expires: Date.now() + Number(ttl) * 1000})
      return 'OK'
    }
    if (name === 'eval' && args[1] === '2') return 0
    if (name === 'eval') {
      const [, , key, owner] = args.map(String)
      return claims.get(key)?.owner === owner && claims.delete(key) ? 1 : 0
    }
    throw new Error('Unexpected Redis command')
  })
})

it('stops calling Prelude for a number for a minute after a fraud block', async () => {
  const start = Date.now()
  const clock = jest.spyOn(Date, 'now').mockReturnValue(start)
  await run(
    Effect.gen(function* () {
      respondWith({status: 'blocked', reason: 'suspicious'})
      expect(yield* create(phone)).toBe('AntiFraudBlock')

      respondWith({status: 'success'})
      clock.mockReturnValue(start + 59_000)
      expect(yield* create(samePhone)).toBe('MaxAttemptsReached')
      expect(preludeRequest).toHaveBeenCalledTimes(1)
      expect(yield* create(otherPhone)).toBe('sent')

      // The denied attempt above must not have extended the cooldown.
      clock.mockReturnValue(start + 60_001)
      expect(yield* create(phone)).toBe('sent')
    })
  )
  clock.mockRestore()
})

it('records only suspicious decisions against the IP and checks it before claiming a number', async () => {
  await run(
    Effect.gen(function* () {
      respondWith({status: 'blocked', reason: 'in_block_list'})
      expect(yield* create(phone)).toBe('AntiFraudBlock')
      expect(command).toHaveBeenCalledTimes(2)

      respondWith({status: 'blocked', reason: 'suspicious'})
      expect(yield* create(otherPhone)).toBe('AntiFraudBlock')
      const ipCheck = command.mock.calls[0][0]
      expect(ipCheck.name).toBe('exists')
      expect(command).toHaveBeenLastCalledWith(
        expect.objectContaining({
          name: 'eval',
          args: [expect.any(String), '2', expect.any(String), ipCheck.args[0]],
        })
      )

      const newPhone = Schema.decodeSync(E164PhoneNumber)('+12025550124')
      command.mockClear().mockImplementationOnce(async () => 1)
      expect(yield* create(newPhone)).toBe('MaxAttemptsReached')
      expect(command).toHaveBeenCalledTimes(1)
      expect(preludeRequest).toHaveBeenCalledTimes(2)

      const otherIp = new CommonHeaders({
        ...headers,
        'cf-connecting-ip': Option.some('192.0.2.2'),
      })
      respondWith({status: 'success'})
      expect(yield* create(newPhone, otherIp)).toBe('sent')
      expect(command.mock.calls[1][0].args[0]).not.toBe(ipCheck.args[0])
    })
  )
})

it('sends one verification per number at a time and allows resends afterwards', async () => {
  await run(
    Effect.gen(function* () {
      respondWith({status: 'success'})
      const results = yield* Effect.all(
        [create(phone), create(samePhone), create(phone)],
        {concurrency: 'unbounded'}
      )
      expect(results.sort()).toEqual([
        'MaxAttemptsReached',
        'MaxAttemptsReached',
        'sent',
      ])
      expect(preludeRequest).toHaveBeenCalledTimes(1)
      expect(yield* create(phone)).toBe('sent')
    })
  )
})

it('does not cool down after failures that are not fraud blocks', async () => {
  await run(
    Effect.gen(function* () {
      const incomplete = Schema.decodeSync(CommonHeaders)({
        'user-agent': 'test',
      })
      expect(yield* create(phone, incomplete)).toBe('AntiFraudBlock')
      expect(preludeRequest).not.toHaveBeenCalled()

      preludeRequest.mockRejectedValue(new Error('offline'))
      expect(yield* create(phone)).toBe('Other')
      expect(preludeRequest).toHaveBeenCalledTimes(1)

      respondWith({status: 'success'})
      expect(yield* create(phone)).toBe('sent')
    })
  )
})

it('fails closed on a claim error and preserves a successful send on release error', async () => {
  await run(
    Effect.gen(function* () {
      expect(redis.duplicate).toHaveBeenCalledWith(
        expect.objectContaining({
          enableOfflineQueue: false,
          autoResendUnfulfilledCommands: false,
          commandTimeout: 2000,
          maxRetriesPerRequest: 0,
        })
      )
      respondWith({status: 'success'})
      command.mockImplementationOnce(offline)
      expect(yield* create(phone)).toBe('Other')
      expect(preludeRequest).not.toHaveBeenCalled()

      command
        .mockImplementationOnce(async () => 0)
        .mockImplementationOnce(async () => 'OK')
        .mockImplementationOnce(offline)
      expect(yield* create(phone)).toBe('sent')
      expect(preludeRequest).toHaveBeenCalledTimes(1)
    })
  )
})

it('rejects a claim that arrives after its deadline', async () => {
  const now = jest.spyOn(performance, 'now').mockReturnValue(0)
  try {
    command
      .mockImplementationOnce(async () => 0)
      .mockImplementationOnce(async () => {
        now.mockReturnValue(2_001)
        return 'OK'
      })
    await run(
      Effect.gen(function* () {
        expect(yield* create(phone)).toBe('Other')
        expect(preludeRequest).not.toHaveBeenCalled()
      })
    )
  } finally {
    now.mockRestore()
  }
})

it('limits metrics to known provider outcomes', () => {
  expect(providerOutcome({status: 'blocked', reason: 'undocumented'})).toBe(
    'blocked_other'
  )
  expect(providerOutcome({status: 'unknown'})).toBe('error')
  expect(providerOutcome({status: 'retry'})).toBe('retry')
})
