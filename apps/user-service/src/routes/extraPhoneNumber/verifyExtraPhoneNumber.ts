import {HttpApiBuilder} from '@effect/platform/index'
import {
  UnauthorizedError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {UserApiSpecification} from '@vexl-next/rest-api/src/services/user/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {createShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/server-utils/src/shortLivedTokenForAddingExtraPhoneNumberUtils'
import {Effect, Option} from 'effect'
import {consumePhoneVerification} from '../login/utils/consumePhoneVerification'

export const verifyExtraPhoneNumberHandler = HttpApiBuilder.handler(
  UserApiSpecification,
  'ExtraPhoneNumber',
  'verifyExtraPhoneNumber',
  (req) =>
    Effect.gen(function* (_) {
      const security = yield* _(CurrentSecurity)
      if (Option.isNone(security.publicKeyV2))
        return yield* _(
          new UnauthorizedError({
            status: 401,
            cause: new Error('Adding extra phone numbers requires publicKeyV2'),
          })
        )
      const publicKeyV2 = security.publicKeyV2.value

      return yield* _(
        consumePhoneVerification(req.payload, (verification) =>
          createShortLivedTokenForAddingExtraPhoneNumber({
            phoneNumberHash: verification.phoneNumber,
            publicKeyV2,
          }).pipe(
            Effect.map((token) => ({hash: verification.phoneNumber, token})),
            UnexpectedServerError.wrapErrors('Error while creating token')
          )
        )
      )
    }).pipe(
      Effect.withSpan('verifyExtraPhoneNumberHandler'),
      makeEndpointEffect
    )
)
