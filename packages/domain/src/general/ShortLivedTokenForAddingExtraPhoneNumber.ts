import {PublicKeyV2} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {Schema, String} from 'effect/index'
import {UnixMilliseconds} from '../utility/UnixMilliseconds.brand'
import {HashedPhoneNumber} from './HashedPhoneNumber.brand'
import {SERVER_HASH_PREFIX} from './ServerHashedNumber'

export const ShortLivedTokenForAddingExtraPhoneNumber = Schema.String.pipe(
  Schema.brand('ShortLivedTokenForAddingExtraPhoneNumber')
)
export type ShortLivedTokenForAddingExtraPhoneNumber =
  typeof ShortLivedTokenForAddingExtraPhoneNumber.Type

export const ShortLivedTokenForAddingExtraPhoneNumberPayload = Schema.Struct({
  // Tokens signed with the server's libsodium key share it with VexlAuthHeader
  purpose: Schema.Literal('addExtraPhoneNumber'),
  phoneNumberHash: HashedPhoneNumber.pipe(
    Schema.filter((hash) => !String.startsWith(SERVER_HASH_PREFIX)(hash))
  ),
  publicKeyV2: PublicKeyV2,
  expiresAt: UnixMilliseconds,
})
export type ShortLivedTokenForAddingExtraPhoneNumberPayload =
  typeof ShortLivedTokenForAddingExtraPhoneNumberPayload.Type

export const ShortLivedTokenForAddingExtraPhoneNumberEncodedPayload =
  Schema.compose(
    Schema.StringFromBase64,
    Schema.parseJson(ShortLivedTokenForAddingExtraPhoneNumberPayload)
  )

export class BadShortLivedTokenForAddingExtraPhoneNumberError extends Schema.TaggedError<BadShortLivedTokenForAddingExtraPhoneNumberError>(
  'BadShortLivedTokenForAddingExtraPhoneNumberError'
)('BadShortLivedTokenForAddingExtraPhoneNumberError', {
  reason: Schema.Literal('CryptoError', 'Expired', 'PublicKeyMismatch'),
}) {}
