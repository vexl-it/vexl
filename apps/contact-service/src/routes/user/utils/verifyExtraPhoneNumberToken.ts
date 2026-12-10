import {type HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {type ShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {type AuthenticatedUserInfo} from '@vexl-next/rest-api/src/apiSecurity'
import {InvalidExtraPhoneNumberProofError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {type ServerCrypto} from '@vexl-next/server-utils/src/ServerCrypto'
import {verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/server-utils/src/shortLivedTokenForAddingExtraPhoneNumberUtils'
import {Effect, Option} from 'effect'

export const verifyExtraPhoneNumberToken = (
  security: AuthenticatedUserInfo,
  token: ShortLivedTokenForAddingExtraPhoneNumber
): Effect.Effect<
  HashedPhoneNumber,
  InvalidExtraPhoneNumberProofError,
  ServerCrypto
> =>
  Option.match(security.publicKeyV2, {
    onNone: () => Effect.fail(new InvalidExtraPhoneNumberProofError()),
    onSome: (expectedPublicKeyV2) =>
      verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber({
        token,
        expectedPublicKeyV2,
      }).pipe(
        Effect.map((payload) => payload.phoneNumberHash),
        Effect.catchTag(
          'BadShortLivedTokenForAddingExtraPhoneNumberError',
          () => Effect.fail(new InvalidExtraPhoneNumberProofError())
        )
      ),
  })
