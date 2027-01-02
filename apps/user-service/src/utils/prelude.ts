import Prelude from '@prelude.so/sdk'
import {
  type E164PhoneNumber,
  toE164PhoneNumber,
} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {type CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {
  UnableToSendVerificationSmsError,
  UnableToVerifySmsCodeError,
  type VerificationNotFoundError,
} from '@vexl-next/rest-api/src/services/user/contracts'
import {type VerificationProviderOutcome} from '@vexl-next/server-utils/src/metrics/verificationCreate'
import {Context, Effect, Layer, Option, Schema} from 'effect/index'
import {preludeApiTokenConfig} from '../configs'
import {SmsVerificationSid} from './SmsVerificationSid.brand'
import {makeVerificationGuard} from './verificationGuard'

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

const verificationSignals = (
  headers: CommonHeaders
): Prelude.VerificationCreateParams['signals'] => ({
  device_model: Option.getOrUndefined(headers.deviceModelOrNone),
  os_version: Option.getOrUndefined(headers.osVersionOrNone),
  ip: Option.getOrUndefined(headers['cf-connecting-ip']),
  app_version: Option.getOrUndefined(headers.clientSemverOrNone),
  device_platform: headers.clientPlatformOrNone.pipe(
    Option.filter((a) => a === 'ANDROID' || a === 'IOS' || a === 'WEB'),
    Option.map((a) => {
      if (a === 'ANDROID') return 'android'
      if (a === 'IOS') return 'ios'
      return 'web'
    }),
    Option.getOrUndefined
  ),
})

const classifyCreate = (
  response: Prelude.VerificationCreateResponse
): VerificationProviderOutcome => {
  if (!response) return 'provider_error'
  if (response.status === 'success' || response.status === 'retry')
    return response.status
  if (response.status !== 'blocked') return 'provider_error'
  switch (response.reason) {
    case 'suspicious':
    case 'in_block_list':
    case 'repeated_attempts':
      return response.reason
    case 'invalid_phone_line':
    case 'invalid_phone_number':
      return 'invalid_number'
    default:
      return 'other_block'
  }
}

const sendError = (
  reason: UnableToSendVerificationSmsError['reason']
): UnableToSendVerificationSmsError =>
  new UnableToSendVerificationSmsError({reason, status: 400})

export class PreludeService extends Context.Tag('PreludeService')<
  PreludeService,
  PreludeOperations
>() {
  static readonly Live = Layer.effect(
    PreludeService,
    Effect.gen(function* () {
      const preludeApiToken = yield* preludeApiTokenConfig
      const preludeClient = new Prelude({apiToken: preludeApiToken})
      const guard = yield* makeVerificationGuard

      const createVerification: PreludeOperations['createVerification'] = (
        phoneNumber,
        headers
      ) =>
        Effect.gen(function* () {
          if (!checkHeadersIncludeAllAntispamFields(headers))
            return yield* sendError('AntiFraudBlock')
          const destination = toE164PhoneNumber(phoneNumber)
          if (Option.isNone(destination))
            return yield* sendError('InvalidPhoneNumber')

          const outcome = yield* guard(
            destination.value,
            Effect.tryPromise(
              async () =>
                await preludeClient.verification.create(
                  {
                    target: {type: 'phone_number', value: phoneNumber},
                    signals: verificationSignals(headers),
                  },
                  {signal: AbortSignal.timeout(15000), maxRetries: 0}
                )
            ).pipe(
              Effect.map(classifyCreate),
              Effect.orElseSucceed(
                (): VerificationProviderOutcome => 'provider_error'
              )
            )
          )
          switch (outcome) {
            case 'success':
              return Schema.decodeSync(SmsVerificationSid)(phoneNumber)
            case 'suspicious':
            case 'in_block_list':
              return yield* sendError('AntiFraudBlock')
            case 'invalid_number':
              return yield* sendError('InvalidPhoneNumber')
            case 'repeated_attempts':
              return yield* sendError('MaxAttemptsReached')
            default:
              return yield* sendError('Other')
          }
        }).pipe(Effect.withSpan('createPreludeVerification'))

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
