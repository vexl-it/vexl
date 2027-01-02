import {ConfigProvider, Effect} from 'effect'
import {randomBytes} from 'node:crypto'
import {makeServerHmac} from './serverHmac'

const make = (
  key: string,
  service: string,
  purpose: string
): ReturnType<typeof makeServerHmac> =>
  makeServerHmac(purpose).pipe(
    Effect.withConfigProvider(
      ConfigProvider.fromMap(
        new Map([
          ['SERVICE_NAME', service],
          ['SECRET_SERVER_HMAC_KEY', key],
        ])
      )
    )
  )

it('shares identifiers across replicas and separates services, purposes and input fields', () => {
  const key = randomBytes(32).toString('base64')
  const hmac = Effect.runSync(make(key, 'user', 'limiter'))
  const same = Effect.runSync(make(key, 'user', 'limiter'))
  const otherService = Effect.runSync(make(key, 'chat', 'limiter'))
  const otherPurpose = Effect.runSync(make(key, 'user', 'other'))
  const original = hmac('ab', 'c')
  expect(same('ab', 'c') === original).toBe(true)
  expect(
    new Set([
      original,
      hmac('a', 'bc'),
      otherService('ab', 'c'),
      otherPurpose('ab', 'c'),
    ]).size
  ).toBe(4)
})

it('rejects invalid key material without revealing it', () => {
  const invalid = randomBytes(31).toString('base64')
  const error = Effect.runSync(Effect.flip(make(invalid, 'user', 'limiter')))
  expect(String(error)).toContain('SECRET_SERVER_HMAC_KEY')
  expect(String(error).includes(invalid)).toBe(false)
})
