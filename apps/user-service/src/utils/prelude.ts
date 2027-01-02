import Prelude from '@prelude.so/sdk'
import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {type CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {
  UnableToSendVerificationSmsError,
  UnableToVerifySmsCodeError,
  type VerificationNotFoundError,
} from '@vexl-next/rest-api/src/services/user/contracts'
import {Context, Effect, Layer, Option, Schema} from 'effect/index'
import {preludeApiTokenConfig} from '../configs'
import {SmsVerificationSid} from './SmsVerificationSid.brand'
import {makeVerificationCooldown} from './verificationCooldown'
import {
  countVerificationOutcome,
  initializeVerificationMetrics,
  providerOutcome,
} from './verificationMetrics'

export interface PreludeOperations {
  createVerification: (
    phoneNumber: E164PhoneNumber,
    requestHeaders: CommonHeaders
  ) => Effect.Effect<SmsVerificationSid, UnableToSendVerificationSmsError>
  checkVerification: (args: {
    sid: SmsVerificationSid
    code: string
  }) => Effect.Effect<
    'valid',
    UnableToVerifySmsCodeError | VerificationNotFoundError
  >
}

const checkHeadersIncludeAllAntispamFields = (
  headers: CommonHeaders
): boolean =>
  Option.isSome(headers['cf-connecting-ip']) &&
  Option.isSome(headers.clientSemverOrNone) &&
  Option.isSome(headers.clientPlatformOrNone) &&
  Option.isSome(headers.deviceModelOrNone) &&
  Option.isSome(headers.osVersionOrNone)

export class PreludeService extends Context.Tag('PreludeService')<
  PreludeService,
  PreludeOperations
>() {
  static readonly Live = Layer.scoped(
    PreludeService,
    Effect.gen(function* () {
      const preludeApiToken = yield* preludeApiTokenConfig
      const preludeClient = new Prelude({apiToken: preludeApiToken})

      const withCooldown = yield* makeVerificationCooldown
      yield* initializeVerificationMetrics

      const sendVerification: PreludeOperations['createVerification'] = (
        phoneNumber,
        headers
      ) =>
        Effect.tryPromise({
          try: async () =>
            await preludeClient.verification.create(
              {
                target: {type: 'phone_number', value: phoneNumber},
                signals: {
                  device_model: Option.getOrUndefined(
                    headers.deviceModelOrNone
                  ),
                  os_version: Option.getOrUndefined(headers.osVersionOrNone),
                  ip: Option.getOrUndefined(headers['cf-connecting-ip']),
                  app_version: Option.getOrUndefined(
                    headers.clientSemverOrNone
                  ),
                  device_platform: headers.clientPlatformOrNone.pipe(
                    Option.filter(
                      (a) => a === 'ANDROID' || a === 'IOS' || a === 'WEB'
                    ),
                    Option.map((a) => {
                      if (a === 'ANDROID') return 'android'
                      if (a === 'IOS') return 'ios'
                      return 'web'
                    }),
                    Option.getOrUndefined
                  ),
                },
              },
              // Every attempt can be charged, so the SDK must not retry on its own.
              {signal: AbortSignal.timeout(15_000), maxRetries: 0}
            ),
          catch: () =>
            new UnableToSendVerificationSmsError({
              reason: 'Other',
              status: 400,
            }),
        }).pipe(
          Effect.tapError(() => countVerificationOutcome('error')),
          Effect.map(providerOutcome),
          Effect.tap(countVerificationOutcome),
          Effect.filterOrFail(
            (outcome) => outcome === 'success',
            (outcome) =>
              new UnableToSendVerificationSmsError({
                reason:
                  outcome === 'in_block_list' || outcome === 'suspicious'
                    ? 'AntiFraudBlock'
                    : outcome === 'invalid_phone_line' ||
                        outcome === 'invalid_phone_number'
                      ? 'InvalidPhoneNumber'
                      : outcome === 'repeated_attempts'
                        ? 'MaxAttemptsReached'
                        : 'Other',
                status: 400,
              })
          ),
          Effect.zipRight(
            Effect.succeed(Schema.decodeSync(SmsVerificationSid)(phoneNumber))
          )
        )

      const createVerification: PreludeOperations['createVerification'] = (
        phoneNumber,
        headers
      ) =>
        (checkHeadersIncludeAllAntispamFields(headers)
          ? withCooldown(phoneNumber)(sendVerification(phoneNumber, headers))
          : Effect.fail(
              new UnableToSendVerificationSmsError({
                reason: 'AntiFraudBlock',
                status: 400,
              })
            )
        ).pipe(Effect.withSpan('createPreludeVerification'))

      const checkVerification: PreludeOperations['checkVerification'] = ({
        code,
        sid,
      }) =>
        Effect.promise(
          async () =>
            await preludeClient.verification.check({
              code,
              target: {type: 'phone_number', value: sid},
            })
        ).pipe(
          Effect.filterOrElse(
            (result) => result.status === 'success',
            (e) => {
              if (e.status === 'expired_or_not_found')
                return new UnableToVerifySmsCodeError({
                  code: '100104',
                  status: 400,
                  reason: 'BadCode',
                })

              return new UnableToVerifySmsCodeError({
                status: 400,
                reason: 'Other',
                code: '100104',
              })
            }
          ),
          Effect.as<'valid'>('valid'),
          Effect.withSpan('checkPreludeVerification')
        )

      return {
        createVerification,
        checkVerification,
      }
    })
  )
}
