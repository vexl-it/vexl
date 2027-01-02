import {
  type E164PhoneNumber,
  toE164PhoneNumber,
} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {unixMillisecondsFromNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {UnableToSendVerificationSmsError} from '@vexl-next/rest-api/src/services/user/contracts'
import {RedisService} from '@vexl-next/server-utils/src/RedisService'
import {makeServerHmac} from '@vexl-next/server-utils/src/serverHmac'
import {Effect, Option, Schema} from 'effect'
import {countVerificationOutcome} from './verificationMetrics'

const COOLDOWN_MS = 60_000

/**
 * Claims the phone number while a verification is being sent, so only one send
 * runs at a time. A fraud block keeps the claim until it expires. Any other
 * result releases it. Denied requests never extend it.
 */
export const makeVerificationCooldown = Effect.gen(function* () {
  const redis = yield* RedisService
  const digest = yield* makeServerHmac('verification/phone')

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

        const claimed = yield* redis
          .setIfNotExists(Schema.Literal(true))(key, true, {
            expiresAt: unixMillisecondsFromNow(COOLDOWN_MS),
          })
          .pipe(
            Effect.tapError(() =>
              Effect.logError('Could not check the verification cooldown')
            ),
            Effect.mapError(
              () =>
                new UnableToSendVerificationSmsError({
                  reason: 'Other',
                  status: 400,
                })
            )
          )

        if (!claimed) {
          yield* countVerificationOutcome('cooldown')
          return yield* new UnableToSendVerificationSmsError({
            reason: 'MaxAttemptsReached',
            status: 400,
          })
        }

        const release = redis
          .delete(key)
          .pipe(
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
