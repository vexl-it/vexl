import {
  type E164PhoneNumber,
  toE164PhoneNumber,
} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {UnableToSendVerificationSmsError} from '@vexl-next/rest-api/src/services/user/contracts'
import {RedisConnectionService} from '@vexl-next/server-utils/src/RedisConnection'
import {duplicateRedisAndConnect} from '@vexl-next/server-utils/src/RedisConnection/createRedisAndConnect'
import {makeServerHmac} from '@vexl-next/server-utils/src/serverHmac'
import {Effect, Option} from 'effect'
import {randomUUID} from 'node:crypto'
import {countVerificationOutcome} from './verificationMetrics'

const redisTimeoutMs = 2_000
const releaseIfOwned = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`

export const makeVerificationCooldown = Effect.gen(function* () {
  const digest = yield* makeServerHmac('verification/phone')
  // Replaying a timed-out claim on reconnect would block a legitimate resend.
  const redis = yield* duplicateRedisAndConnect(yield* RedisConnectionService, {
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    maxRetriesPerRequest: 0,
    commandTimeout: redisTimeoutMs,
  })
  // Command failures are reported below. Never print raw Redis connection errors.
  redis.on('error', () => {})

  return (phoneNumber: E164PhoneNumber) =>
    <A>(
      send: Effect.Effect<A, UnableToSendVerificationSmsError>
    ): Effect.Effect<A, UnableToSendVerificationSmsError> =>
      Effect.gen(function* () {
        const normalized = Option.getOrElse(
          toE164PhoneNumber(phoneNumber),
          () => phoneNumber
        )
        const key = `verificationCooldown:${digest(normalized)}`
        const owner = randomUUID()
        const start = performance.now()
        const claimed = yield* Effect.tryPromise(
          async () => await redis.set(key, owner, 'EX', 60, 'NX')
        ).pipe(Effect.orElseSucceed(() => undefined))

        // A paused event loop can resume with a stale reply before the timeout runs.
        if (
          claimed === undefined ||
          performance.now() - start >= redisTimeoutMs
        ) {
          yield* countVerificationOutcome('guard_error')
          yield* Effect.logWarning('Could not check the verification cooldown')
          return yield* new UnableToSendVerificationSmsError({
            reason: 'Other',
            status: 400,
          })
        }
        if (claimed !== 'OK') {
          yield* countVerificationOutcome('cooldown')
          return yield* new UnableToSendVerificationSmsError({
            reason: 'MaxAttemptsReached',
            status: 400,
          })
        }

        const release = Effect.tryPromise(
          async () => await redis.eval(releaseIfOwned, 1, key, owner)
        ).pipe(
          Effect.catchAll(() =>
            Effect.logWarning('Could not release the verification cooldown')
          )
        )

        return yield* send.pipe(
          Effect.tapBoth({
            onFailure: (e) =>
              e.reason === 'AntiFraudBlock' ? Effect.void : release,
            onSuccess: () => release,
          })
        )
        // A client disconnect must not hide the outcome of a paid request.
      }).pipe(Effect.uninterruptible)
})
