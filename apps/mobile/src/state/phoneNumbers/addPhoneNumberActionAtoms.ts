import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {type HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {type ShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {
  type InitPhoneVerificationResponse,
  type PhoneNumberVerificationId,
} from '@vexl-next/rest-api/src/services/user/contracts'
import {Effect, Schema} from 'effect'
import {atom} from 'jotai'
import {apiAtom} from '../../api'
import {type SessionV2} from '../../brands/Session.brand'
import {withLoadingOverlayAtom} from '../../components/LoadingOverlayProvider'
import {initPhoneVerificationAtom} from '../../components/LoginFlow/api/initPhoneVerificationAtom'
import {verificationCodeErrorMessage} from '../../components/LoginFlow/api/verificationCodeErrorMessage'
import {translationAtom} from '../../utils/localization/I18nProvider'
import {updateAndReencryptAllConnectionsActionAtom} from '../connections/atom/updateAndReencryptAllConnectionsActionAtom'
import {sessionDataOrDummyAtom} from '../session'
import {
  addPhoneNumberToSession,
  PhoneNumberAlreadyInAccountError,
  sessionHasPhoneNumber,
} from '../session/sessionPhoneNumbers'

// `message` is translated and ready to show
export class SendVerificationSmsError extends Schema.TaggedError<SendVerificationSmsError>(
  'SendVerificationSmsError'
)('SendVerificationSmsError', {message: Schema.String}) {}

// `message` is translated and ready to show
export class VerificationCodeError extends Schema.TaggedError<VerificationCodeError>(
  'VerificationCodeError'
)('VerificationCodeError', {message: Schema.String}) {}

export interface VerifiedPhoneNumber {
  readonly phoneNumber: E164PhoneNumber
  readonly hash: HashedPhoneNumber
  // Short lived, kept only in memory until the number is added
  readonly token: ShortLivedTokenForAddingExtraPhoneNumber
  // Adding the number replaces that account, warn the user first
  readonly hasExistingVexlAccount: boolean
}

const ensureNotInAccount = (
  session: SessionV2,
  phoneNumber: E164PhoneNumber
): Effect.Effect<void, PhoneNumberAlreadyInAccountError> =>
  sessionHasPhoneNumber(session, phoneNumber)
    ? Effect.fail(new PhoneNumberAlreadyInAccountError())
    : Effect.void

/**
 * Step 1 of adding a phone number: sends the verification SMS.
 */
export const startPhoneNumberVerificationActionAtom = atom(
  null,
  (
    get,
    set,
    phoneNumber: E164PhoneNumber
  ): Effect.Effect<
    InitPhoneVerificationResponse,
    PhoneNumberAlreadyInAccountError | SendVerificationSmsError
  > =>
    ensureNotInAccount(get(sessionDataOrDummyAtom), phoneNumber).pipe(
      Effect.andThen(() =>
        set(initPhoneVerificationAtom, phoneNumber).pipe(
          Effect.mapError((message) => new SendVerificationSmsError({message}))
        )
      )
    )
)

/**
 * Step 2 of adding a phone number: verifies the SMS code and gets a token
 * for adding the number to the account. Nothing is stored yet.
 */
export const verifyPhoneNumberToAddActionAtom = atom(
  null,
  (
    get,
    _set,
    {
      phoneNumber,
      verificationId,
      code,
    }: {
      phoneNumber: E164PhoneNumber
      verificationId: PhoneNumberVerificationId
      code: string
    }
  ) =>
    Effect.gen(function* (_) {
      yield* _(ensureNotInAccount(get(sessionDataOrDummyAtom), phoneNumber))
      const api = get(apiAtom)

      const {hash, token} = yield* _(
        api.user.verifyExtraPhoneNumber({id: verificationId, code}),
        Effect.mapError(
          (e) =>
            new VerificationCodeError({
              message: verificationCodeErrorMessage(e, get(translationAtom).t),
            })
        )
      )
      const {exists} = yield* _(
        api.contact.checkExtraPhoneNumberExists({
          token,
          notifyExistingUserAboutLogin: true,
        })
      )

      return {
        phoneNumber,
        hash,
        token,
        hasExistingVexlAccount: exists,
      } satisfies VerifiedPhoneNumber
    })
)

/**
 * Step 3 of adding a phone number, after the user confirmed: attaches the
 * number to the account on contact-service (replacing an account it may
 * have) and stores it in the session.
 */
export const addVerifiedPhoneNumberActionAtom = atom(
  null,
  (get, set, verified: VerifiedPhoneNumber) =>
    Effect.gen(function* (_) {
      yield* _(
        ensureNotInAccount(get(sessionDataOrDummyAtom), verified.phoneNumber)
      )

      yield* _(
        get(apiAtom).contact.addExtraPhoneNumber({token: verified.token}),
        set(withLoadingOverlayAtom)
      )

      set(
        sessionDataOrDummyAtom,
        yield* _(
          addPhoneNumberToSession(get(sessionDataOrDummyAtom), {
            phoneNumber: verified.phoneNumber,
            hash: verified.hash,
          })
        )
      )

      // People who saved the number are connections now
      yield* _(set(updateAndReencryptAllConnectionsActionAtom, {}))
    })
)
