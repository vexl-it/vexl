import {type PublicKeyV2} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {type HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {
  BadShortLivedTokenForAddingExtraPhoneNumberError,
  ShortLivedTokenForAddingExtraPhoneNumber,
  ShortLivedTokenForAddingExtraPhoneNumberEncodedPayload,
  type ShortLivedTokenForAddingExtraPhoneNumberPayload,
} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {
  unixMillisecondsFromNow,
  unixMillisecondsNow,
} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {
  CryptoBoxSignature,
  type CryptoError,
} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {Effect, pipe, Schema, String} from 'effect/index'
import {type ParseError} from 'effect/ParseResult'
import {ServerCrypto} from './ServerCrypto'

const TOKEN_EXPIRES_AFTER_MILLIS = 1000 * 60 * 5
const TOKEN_SEPARATOR = '.'

export const createShortLivedTokenForAddingExtraPhoneNumber = ({
  phoneNumberHash,
  publicKeyV2,
}: {
  phoneNumberHash: HashedPhoneNumber
  publicKeyV2: PublicKeyV2
}): Effect.Effect<
  ShortLivedTokenForAddingExtraPhoneNumber,
  ParseError | CryptoError,
  ServerCrypto
> =>
  Effect.gen(function* () {
    const crypto = yield* ServerCrypto
    const encodedPayload = yield* Schema.encode(
      ShortLivedTokenForAddingExtraPhoneNumberEncodedPayload
    )({
      purpose: 'addExtraPhoneNumber',
      phoneNumberHash,
      publicKeyV2,
      expiresAt: unixMillisecondsFromNow(TOKEN_EXPIRES_AFTER_MILLIS),
    })
    const signature = yield* crypto.cryptoBoxSign(encodedPayload)
    return yield* Schema.decode(ShortLivedTokenForAddingExtraPhoneNumber)(
      `${encodedPayload}${TOKEN_SEPARATOR}${signature}`
    )
  })

const parseTokenParts = (
  token: ShortLivedTokenForAddingExtraPhoneNumber
): Effect.Effect<
  {encodedPayload: string; signature: CryptoBoxSignature},
  BadShortLivedTokenForAddingExtraPhoneNumberError
> => {
  const parts = String.split(TOKEN_SEPARATOR)(token)
  if (parts.length !== 2 || !parts[0] || !parts[1])
    return Effect.fail(
      new BadShortLivedTokenForAddingExtraPhoneNumberError({
        reason: 'CryptoError',
      })
    )

  const [encodedPayload, rawSignature] = parts
  return Schema.decode(CryptoBoxSignature)(rawSignature).pipe(
    Effect.map((signature) => ({encodedPayload, signature})),
    Effect.mapError(
      () =>
        new BadShortLivedTokenForAddingExtraPhoneNumberError({
          reason: 'CryptoError',
        })
    )
  )
}

export const verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber = ({
  token,
  expectedPublicKeyV2,
}: {
  token: ShortLivedTokenForAddingExtraPhoneNumber
  expectedPublicKeyV2: PublicKeyV2
}): Effect.Effect<
  ShortLivedTokenForAddingExtraPhoneNumberPayload,
  BadShortLivedTokenForAddingExtraPhoneNumberError,
  ServerCrypto
> =>
  Effect.gen(function* () {
    const crypto = yield* ServerCrypto
    const {encodedPayload, signature} = yield* parseTokenParts(token)

    const isValid = yield* pipe(
      crypto.cryptoBoxVerifySignature(encodedPayload, signature),
      Effect.catchAll(() =>
        Effect.fail(
          new BadShortLivedTokenForAddingExtraPhoneNumberError({
            reason: 'CryptoError',
          })
        )
      )
    )

    if (!isValid)
      return yield* new BadShortLivedTokenForAddingExtraPhoneNumberError({
        reason: 'CryptoError',
      })

    const payload = yield* pipe(
      Schema.decode(ShortLivedTokenForAddingExtraPhoneNumberEncodedPayload)(
        encodedPayload
      ),
      Effect.catchAll(() =>
        Effect.fail(
          new BadShortLivedTokenForAddingExtraPhoneNumberError({
            reason: 'CryptoError',
          })
        )
      )
    )

    if (payload.expiresAt < unixMillisecondsNow())
      return yield* new BadShortLivedTokenForAddingExtraPhoneNumberError({
        reason: 'Expired',
      })

    if (payload.publicKeyV2 !== expectedPublicKeyV2)
      return yield* new BadShortLivedTokenForAddingExtraPhoneNumberError({
        reason: 'PublicKeyMismatch',
      })

    return payload
  })
