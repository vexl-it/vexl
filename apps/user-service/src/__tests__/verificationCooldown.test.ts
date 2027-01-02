import Prelude from '@prelude.so/sdk'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {mockedRedisLayer} from '@vexl-next/server-utils/src/tests/mockedRedisLayer'
import {ConfigProvider, Effect, Layer, Schema} from 'effect'
import {randomBytes} from 'node:crypto'
import {PreludeService} from '../utils/prelude'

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

const run = async (
  program: Effect.Effect<void, never, PreludeService>
): Promise<void> => {
  await Effect.runPromise(
    program.pipe(
      Effect.provide(
        PreludeService.Live.pipe(
          Layer.provide(mockedRedisLayer),
          Layer.provide(
            Layer.setConfigProvider(
              ConfigProvider.fromMap(
                new Map([
                  ['SERVICE_NAME', 'User service - test'],
                  ['PRELUDE_API_TOKEN', 'test'],
                  [
                    'SECRET_SERVER_HMAC_KEY',
                    randomBytes(32).toString('base64'),
                  ],
                ])
              )
            )
          )
        )
      )
    )
  )
}

beforeEach(() => {
  preludeRequest.mockReset()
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
