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
import {
  countVerificationOutcome,
  type ProviderOutcome,
} from './verificationMetrics'

const redisTimeoutMs = 2_000
const releaseIfOwned = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`

// A concurrent burst can start one cooldown. Only a later burst can advance it.
const recordSuspicious = `
local levelKey, blockKey = KEYS[1], KEYS[2]
if redis.call('EXISTS', blockKey) == 1 then return 0 end

local level = redis.call('GET', levelKey)
if not level then
  redis.call('SET', levelKey, 0, 'EX', 5 * 60)
  return 0
end

local minutes = {1, 5, 15, 30, 60}
local nextLevel = math.min(tonumber(level) + 1, #minutes)
redis.call('SET', levelKey, nextLevel, 'EX', 2 * 60 * 60)
redis.call('SET', blockKey, 1, 'EX', minutes[nextLevel] * 60)
return nextLevel
`

export const makeVerificationCooldown = Effect.gen(function* () {
  const phoneDigest = yield* makeServerHmac('verification/phone')
  const ipDigest = yield* makeServerHmac('verification/ip')
  // Replaying a timed-out claim on reconnect would block a legitimate resend.
  const redis = yield* duplicateRedisAndConnect(yield* RedisConnectionService, {
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    maxRetriesPerRequest: 0,
    commandTimeout: redisTimeoutMs,
  })
  // Command failures are reported below. Never print raw Redis connection errors.
  redis.on('error', () => {})

  return (phoneNumber: E164PhoneNumber, ip: string) =>
    (
      send: Effect.Effect<ProviderOutcome>
    ): Effect.Effect<ProviderOutcome, UnableToSendVerificationSmsError> =>
      Effect.gen(function* () {
        const normalized = Option.getOrElse(
          toE164PhoneNumber(phoneNumber),
          () => phoneNumber
        )
        const phoneKey = `verificationCooldown:${phoneDigest(normalized)}`
        const ipKey = `verificationIp:{${ipDigest(ip)}}`
        const blockKey = `${ipKey}:blocked`
        const owner = randomUUID()
        const start = performance.now()

        // Keep the IP and phone identifiers out of the same Redis command.
        const decision = yield* Effect.tryPromise(
          async (): Promise<'allowed' | 'ip_cooldown' | 'cooldown'> => {
            if (await redis.exists(blockKey)) return 'ip_cooldown'
            const claimed = await redis.set(phoneKey, owner, 'EX', 60, 'NX')
            return claimed === 'OK' ? 'allowed' : 'cooldown'
          }
        ).pipe(Effect.orElseSucceed(() => undefined))

        // A paused event loop can resume with a stale reply before the timeout runs.
        if (
          decision === undefined ||
          performance.now() - start >= redisTimeoutMs
        ) {
          yield* countVerificationOutcome('guard_error')
          yield* Effect.logWarning('Could not check the verification cooldown')
          return yield* new UnableToSendVerificationSmsError({
            reason: 'Other',
            status: 400,
          })
        }
        if (decision !== 'allowed') {
          yield* countVerificationOutcome(decision)
          return yield* new UnableToSendVerificationSmsError({
            reason: 'MaxAttemptsReached',
            status: 400,
          })
        }

        const outcome = yield* send
        if (outcome === 'suspicious') {
          yield* Effect.tryPromise(
            async () =>
              await redis.eval(recordSuspicious, 2, `${ipKey}:level`, blockKey)
          ).pipe(
            Effect.catchAll(() =>
              Effect.logWarning('Could not record the IP cooldown')
            )
          )
        } else if (outcome !== 'in_block_list') {
          yield* Effect.tryPromise(
            async () => await redis.eval(releaseIfOwned, 1, phoneKey, owner)
          ).pipe(
            Effect.catchAll(() =>
              Effect.logWarning('Could not release the verification cooldown')
            )
          )
        }
        return outcome
        // A client disconnect must not hide the outcome of a paid request.
      }).pipe(Effect.uninterruptible)
})
