import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {generateUuid} from '@vexl-next/domain/src/utility/Uuid.brand'
import {UnableToSendVerificationSmsError} from '@vexl-next/rest-api/src/services/user/contracts'
import {
  RedisNamespacePrefixConfig,
  shouldDisableMetrics,
} from '@vexl-next/server-utils/src/commonConfigs'
import {MetricsMessage} from '@vexl-next/server-utils/src/metrics/domain'
import {MetricsClientService} from '@vexl-next/server-utils/src/metrics/MetricsClientService'
import {reportMetricForked} from '@vexl-next/server-utils/src/metrics/reportMetricForked'
import {
  VERIFICATION_CREATE,
  type VerificationCreateOutcome,
  type VerificationProviderOutcome,
} from '@vexl-next/server-utils/src/metrics/verificationCreate'
import {RedisConnectionService} from '@vexl-next/server-utils/src/RedisConnection'
import {Effect, Exit, Redacted, Schema} from 'effect'
import {createHmac, randomUUID} from 'node:crypto'
import {verificationHmacKeyConfig} from '../configs'

// A single key changes atomically from a lease to a cooldown. Only a
// provider decision may refresh the separate ten-minute history marker.
const acquire = `
local state = redis.call('GET', KEYS[1])
if state == 'cooldown' then return 'cooldown' end
if state then return 'in_flight' end
redis.call('SET', KEYS[1], ARGV[1], 'EX', 30)
return 'acquired'
`

const finish = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
if ARGV[2] == 'suspicious' then
  local repeated = redis.call('EXISTS', KEYS[2]) == 1
  redis.call('SET', KEYS[1], 'cooldown', 'EX', repeated and 300 or 60)
  redis.call('SET', KEYS[2], '1', 'EX', 600)
else
  redis.call('DEL', KEYS[1])
end
return 1
`

const decodeAdmission = Schema.decodeUnknown(
  Schema.Literal('acquired', 'in_flight', 'cooldown')
)

export const makeVerificationGuard = Effect.gen(function* () {
  const redis = yield* RedisConnectionService
  const prefix = yield* RedisNamespacePrefixConfig
  const secret = yield* verificationHmacKeyConfig
  const metrics = yield* MetricsClientService
  const disabled = yield* shouldDisableMetrics

  const report = (outcome: VerificationCreateOutcome): Effect.Effect<void> =>
    disabled
      ? Effect.void
      : reportMetricForked(
          new MetricsMessage({
            uuid: generateUuid(),
            name: VERIFICATION_CREATE,
            attributes: {outcome},
          })
        ).pipe(Effect.provideService(MetricsClientService, metrics))

  const evaluate = (
    script: string,
    keys: string[],
    ...args: string[]
  ): Effect.Effect<unknown> =>
    Effect.tryPromise(
      async () => await redis.eval(script, keys.length, ...keys, ...args)
    ).pipe(
      Effect.interruptible,
      Effect.timeout('2 seconds'),
      Effect.orElseSucceed(() => null)
    )

  return (
    destination: E164PhoneNumber,
    create: Effect.Effect<VerificationProviderOutcome>
  ): Effect.Effect<
    VerificationProviderOutcome,
    UnableToSendVerificationSmsError
  > =>
    Effect.gen(function* () {
      const digest = createHmac('sha256', Redacted.value(secret))
        .update('verification-create:v1:')
        .update(destination)
        .digest('hex')
      const key = `${prefix}:userService:verification:{${digest}}`
      const owner = randomUUID()
      const admission = yield* evaluate(acquire, [key], owner).pipe(
        Effect.flatMap(decodeAdmission),
        Effect.orElseSucceed((): 'guard_error' => 'guard_error')
      )
      if (admission !== 'acquired') {
        yield* report(admission)
        return yield* new UnableToSendVerificationSmsError({
          reason: 'MaxAttemptsReached',
          status: 400,
        })
      }

      // A caller disconnect must not release the lease while Prelude is still processing.
      return yield* create.pipe(
        Effect.tap(report),
        Effect.onExit((exit) =>
          evaluate(
            finish,
            [key, `${key}:history`],
            owner,
            Exit.isSuccess(exit) ? exit.value : 'release'
          ).pipe(
            Effect.flatMap((released) =>
              released === 1 ? Effect.void : report('guard_error')
            )
          )
        )
      )
    }).pipe(Effect.uninterruptible)
})
