import {Headers, HttpApiMiddleware} from '@effect/platform'
import {PublicKeyV2} from '@vexl-next/cryptography'
import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {
  UnauthorizedError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {EcdsaSignature} from '@vexl-next/generic-utils/src/effect-helpers/EcdsaSignature.brand'
import {Clock, Context, Effect, Schema} from 'effect'
import {CommonHeaders} from './commonHeaders'
import {
  HEADER_AUTHORIZATION,
  HEADER_HASH,
  HEADER_PUBLIC_KEY,
  HEADER_SIGNATURE,
  sensitiveHeaders,
} from './constants'
import {RequestSigner} from './requestSignature'
import {type GetUserSessionCredentials} from './UserSessionCredentials.brand'
import {VexlAuthHeader} from './VexlAuthHeader'

export const SecurityHeaders = Schema.Struct({
  [HEADER_HASH]: HashedPhoneNumber,
  [HEADER_SIGNATURE]: EcdsaSignature,
  [HEADER_PUBLIC_KEY]: PublicKeyPemBase64,
  [HEADER_AUTHORIZATION]: Schema.UndefinedOr(VexlAuthHeader),
})

export type SecurityHeaders = typeof SecurityHeaders.Type

const AuthenticatedUserInfo = Schema.Struct({
  hash: HashedPhoneNumber,
  publicKey: PublicKeyPemBase64,
  publicKeyV2: Schema.optionalWith(PublicKeyV2, {as: 'Option'}),
})
export type AuthenticatedUserInfo = typeof AuthenticatedUserInfo.Type

export class CurrentSecurity extends Context.Tag('CurrentSecurity')<
  CurrentSecurity,
  AuthenticatedUserInfo
>() {}

export class ServerSecurityMiddleware extends HttpApiMiddleware.Tag<ServerSecurityMiddleware>()(
  'ServerSecurityMiddleware',
  {
    optional: false,
    provides: CurrentSecurity,
    failure: Schema.Union(UnauthorizedError, UnexpectedServerError),
  }
) {}

export class CommonAndSecurityHeaders extends CommonHeaders.extend<CommonAndSecurityHeaders>(
  'CommonAndSecurityHeaders'
)(SecurityHeaders) {}

export const makeCommonAndSecurityHeaders = (
  getUserSessionCredentials: GetUserSessionCredentials,
  commonHeaders: CommonHeaders
): typeof CommonAndSecurityHeaders.Type => {
  const credentials = getUserSessionCredentials()
  return new CommonAndSecurityHeaders({
    ...commonHeaders,
    [HEADER_PUBLIC_KEY]: credentials.publicKey,
    [HEADER_SIGNATURE]: credentials.signature,
    [HEADER_HASH]: credentials.hash,
    [HEADER_AUTHORIZATION]: credentials.vexlAuthHeader,
  })
}

/**
 * Creates a helper that builds an authenticated request with the security
 * headers evaluated lazily - when the returned effect runs (once per request),
 * never while the request is being constructed. Every request therefore reads
 * the current session credentials, and a throwing `getUserSessionCredentials`
 * (see the mobile app's SessionNotReadyError tripwire) surfaces as a defect
 * inside the returned effect instead of a synchronous exception in whatever
 * code builds the request.
 */
export const makeRequestWithCommonAndSecurityHeaders = (
  getUserSessionCredentials: GetUserSessionCredentials,
  commonHeaders: CommonHeaders
) => {
  let clockOffsetMs = 0
  return <A, E, R>(
    makeRequest: (
      headers: typeof CommonAndSecurityHeaders.Type
    ) => Effect.Effect<A, E, R>
  ): Effect.Effect<A, E, R> =>
    Effect.suspend(() => {
      const credentials = getUserSessionCredentials()
      const request = makeRequest(
        makeCommonAndSecurityHeaders(() => credentials, commonHeaders)
      ).pipe(
        Effect.locallyWith(Headers.currentRedactedNames, (names) => [
          ...names,
          ...sensitiveHeaders,
        ])
      )
      const sign = credentials.signRequest
      if (!sign) return request

      const send = (): Effect.Effect<A, E, R> =>
        Effect.provideService(request, RequestSigner, {sign, clockOffsetMs})
      return send().pipe(
        Effect.catchAll((error) =>
          Effect.gen(function* () {
            // Only a clock rejection from middleware, before the handler ran, is safe to retry.
            if (
              !(error instanceof UnauthorizedError) ||
              error.signatureServerTimeMs === undefined
            )
              return yield* Effect.fail(error)
            clockOffsetMs =
              error.signatureServerTimeMs - (yield* Clock.currentTimeMillis)
            return yield* send()
          })
        )
      )
    })
}
