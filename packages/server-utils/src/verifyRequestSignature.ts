import {HttpServerRequest} from '@effect/platform'
import {sha256} from '@vexl-next/cryptography/src/operations/sha'
import {
  UnauthorizedError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {
  unixMillisecondsFromNow,
  unixMillisecondsNow,
} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {
  CryptoBoxSignature,
  cryptoBoxVerifySignature,
  ecdsaVerifyE,
} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {EcdsaSignature} from '@vexl-next/generic-utils/src/effect-helpers/EcdsaSignature.brand'
import {type AuthenticatedUserInfo} from '@vexl-next/rest-api/src/apiSecurity'
import {HEADER_SIGNATURE_V2} from '@vexl-next/rest-api/src/constants'
import {requestSignatureMessage} from '@vexl-next/rest-api/src/requestSignature'
import {Effect, Option, Schema} from 'effect'
import {RedisService} from './RedisService'

const maxClockSkewMs = 120_000
const SignatureParts = Schema.Tuple(
  Schema.String.pipe(Schema.pattern(/^\d{13}$/)),
  Schema.String.pipe(Schema.pattern(/^[0-9a-f]{32}$/)),
  Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9+/_=-]{1,160}$/))
)

export const verifyRequestSignature = ({
  service,
  user: {publicKey, publicKeyV2},
  required,
  enrollment,
}: {
  service: string
  user: Pick<AuthenticatedUserInfo, 'publicKey' | 'publicKeyV2'>
  required: boolean
  enrollment: boolean
}): Effect.Effect<
  void,
  UnauthorizedError | UnexpectedServerError,
  HttpServerRequest.HttpServerRequest | RedisService
> =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest
    const header = request.headers[HEADER_SIGNATURE_V2]
    if (!required && header === undefined) return

    const invalid = (): UnauthorizedError =>
      new UnauthorizedError({
        status: 401,
        cause: new Error('Invalid request signature'),
      })
    if (!header) return yield* Effect.fail(invalid())
    const [timestamp, nonce, signature] = yield* Schema.decodeUnknown(
      SignatureParts
    )(header.split('.')).pipe(Effect.mapError(invalid))
    const now = unixMillisecondsNow()
    if (Math.abs(now - Number(timestamp)) > maxClockSkewMs) {
      return yield* new UnauthorizedError({
        status: 401,
        cause: 'Clock skew',
        signatureServerTimeMs: now,
      })
    }

    // Effect's JSON decoder shares the cached text with the middleware.
    const message = requestSignatureMessage({
      service,
      method: request.method,
      target: request.url,
      headers: request.headers,
      body: yield* request.text.pipe(Effect.mapError(invalid)),
      timestamp,
      nonce,
    })
    // Only the two enrollment routes use V1. Never select the key from the header.
    const valid = enrollment
      ? yield* ecdsaVerifyE(publicKey)({
          data: message,
          signature: EcdsaSignature.make(signature),
        }).pipe(Effect.mapError(invalid))
      : Option.isSome(publicKeyV2) &&
        Schema.is(CryptoBoxSignature)(signature) &&
        (yield* cryptoBoxVerifySignature(publicKeyV2.value)(
          message,
          signature
        ).pipe(Effect.mapError(invalid)))
    if (!valid) return yield* Effect.fail(invalid())

    const redis = yield* RedisService
    const firstUse = yield* redis
      .setIfNotExists(Schema.Literal(true))(
        `request-v2:${sha256(publicKey + ':' + nonce)}`,
        true,
        // Cover the full window plus a little drift between Redis and the API.
        {expiresAt: unixMillisecondsFromNow(2 * maxClockSkewMs + 5_000)}
      )
      .pipe(Effect.mapError(() => UnexpectedServerError.blindError()))
    if (!firstUse) return yield* Effect.fail(invalid())
  })
