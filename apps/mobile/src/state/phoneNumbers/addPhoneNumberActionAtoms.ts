import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {
  type InitPhoneVerificationResponse,
  type PhoneNumberVerificationId,
} from '@vexl-next/rest-api/src/services/user/contracts'
import {Effect, Schema} from 'effect'
import {atom} from 'jotai'
import {apiAtom} from '../../api'
import {contactApiForSession} from '../../api/contactApiForSession'
import {
  type SessionPhoneNumber,
  type SessionV2,
} from '../../brands/Session.brand'
import {withLoadingOverlayAtom} from '../../components/LoadingOverlayProvider'
import {initPhoneVerificationAtom} from '../../components/LoginFlow/api/initPhoneVerificationAtom'
import {verifyPhoneNumberAtom} from '../../components/LoginFlow/api/verifyPhoneNumberAtom'
import {updateAndReencryptAllConnectionsActionAtom} from '../connections/atom/updateAndReencryptAllConnectionsActionAtom'
import {sessionDataOrDummyAtom} from '../session'
import {
  addPhoneNumberToSession,
  PhoneNumberAlreadyInAccountError,
  sessionHasPhoneNumber,
} from '../session/sessionPhoneNumbers'
import {upgradeSessionCredentials} from '../session/upgradeSession'
import {verifyLoginChallenge} from '../session/verifyLoginChallenge'

// `message` is translated and ready to show
export class SendVerificationSmsError extends Schema.TaggedError<SendVerificationSmsError>(
  'SendVerificationSmsError'
)('SendVerificationSmsError', {message: Schema.String}) {}

// `message` is translated and ready to show
export class VerificationCodeError extends Schema.TaggedError<VerificationCodeError>(
  'VerificationCodeError'
)('VerificationCodeError', {message: Schema.String}) {}

export interface VerifiedPhoneNumber extends SessionPhoneNumber {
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
 * Step 2 of adding a phone number: verifies the SMS code with the account's
 * key and gets credentials for the number. Nothing is stored yet.
 */
export const verifyPhoneNumberToAddActionAtom = atom(
  null,
  (
    get,
    set,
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
      const session = get(sessionDataOrDummyAtom)
      yield* _(ensureNotInAccount(session, phoneNumber))

      const {challenge} = yield* _(
        set(verifyPhoneNumberAtom, {
          code,
          id: verificationId,
          userPublicKey: session.privateKey.publicKeyPemBase64,
        }),
        Effect.mapError((message) => new VerificationCodeError({message}))
      )

      return yield* _(
        verifyLoginChallenge({
          userApi: get(apiAtom).user,
          privateKey: session.privateKey,
          challenge,
        }),
        Effect.flatMap((credentials) =>
          upgradeSessionCredentials(credentials, session.keyPairV2)
        ),
        Effect.flatMap((sessionCredentials) => {
          const verified = {phoneNumber, sessionCredentials}
          return contactApiForSession(get, {...session, ...verified})
            .checkUserExists({notifyExistingUserAboutLogin: true})
            .pipe(
              Effect.map(({exists}) => ({
                ...verified,
                hasExistingVexlAccount: exists,
              }))
            )
        })
      )
    })
)

/**
 * Step 3 of adding a phone number, after the user confirmed: attaches the
 * number to the account on contact-service (replacing an account it may
 * have) and stores it in the session.
 */
export const addVerifiedPhoneNumberActionAtom = atom(
  null,
  (get, set, verified: SessionPhoneNumber) =>
    Effect.gen(function* (_) {
      yield* _(
        ensureNotInAccount(get(sessionDataOrDummyAtom), verified.phoneNumber)
      )

      yield* _(
        get(apiAtom).contact.addExtraPhoneNumber({
          hash: verified.sessionCredentials.hash,
          signature: verified.sessionCredentials.signature,
        }),
        set(withLoadingOverlayAtom)
      )

      set(
        sessionDataOrDummyAtom,
        yield* _(addPhoneNumberToSession(get(sessionDataOrDummyAtom), verified))
      )

      // People who saved the number are connections now
      yield* _(set(updateAndReencryptAllConnectionsActionAtom, {}))
    })
)
