import {FetchHttpClient} from '@effect/platform/index'
import {type KeyHolder} from '@vexl-next/cryptography/src'
import {type PublicKeyV2} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {type MasterSeed} from '@vexl-next/domain/src/general/MasterSeed.brand'
import {
  EcdsaSignature,
  ecdsaSignE,
} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {contact, user} from '@vexl-next/rest-api/src'
import {type VerifyPhoneNumberResponse} from '@vexl-next/rest-api/src/services/user/contracts'
import {Effect, Match, Option, Schema} from 'effect'
import * as O from 'fp-ts/Option'
import {atom} from 'jotai'
import {apiAtom, apiEnv, platform} from '../../../api'
import {contactApiForSession} from '../../../api/contactApiForSession'
import {type Session, type SessionV2} from '../../../brands/Session.brand'
import {defaultCurrencyBaseOnCountryCodeActionAtom} from '../../../state/defaultCurrencyBaseOnCountryCodeActionAtom'
import {initializeKeyDerivationCountersActionAtom} from '../../../state/keyDerivation'
import {acceptLegalDocumentsAtLoginActionAtom} from '../../../state/legalDocumentsUpdate'
import {createVexlSecretAndSessionTokenActionAtom} from '../../../state/notifications/actions/createVexlSecretAndSessionTokenActionAtom'
import {sessionAtom} from '../../../state/session'
import {loginSessionWithProof} from '../../../state/session/loginSession'
import {upgradeSession} from '../../../state/session/upgradeSession'
import {
  reportExistingAccountActionAtom,
  reportRegisteredActionAtom,
} from '../../../utils/analytics'
import {
  appSource,
  deviceModel,
  osVersion,
  version,
  versionCode,
} from '../../../utils/environment'
import {translationAtom} from '../../../utils/localization/I18nProvider'
import {beginMarketplaceReadyNotificationFlowActionAtom} from '../../../utils/marketplaceReadyNotification/store'
import {navigationRef} from '../../../utils/navigation'
import {isDeveloperAtom} from '../../../utils/preferences'
import reportError from '../../../utils/reportError'
import {showErrorAlert} from '../../ErrorAlert'
import {globalDialogAtom} from '../../GlobalDialog'

const TARGET_TIME_MILLISECONDS = 3000

function resetNavigationToIntroScreen(): void {
  if (navigationRef.isReady()) {
    navigationRef.navigate('LoginFlow', {screen: 'PhoneNumber'})
  }
}

const handleUserCreationActionAtom = atom(
  null,
  (
    get,
    set,
    {
      session,
      existingAccount,
    }: {
      session: SessionV2
      existingAccount: boolean
    }
  ) => {
    return Effect.gen(function* () {
      const startedAt = Date.now()

      yield* contactApiForSession(get, session).createUser({
        publicKeyV2: Option.none<PublicKeyV2>(),
        vexlNotificationToken: Option.fromNullable(
          session.sessionNotificationToken
        ),
        ...(yield* loginSessionWithProof(session)),
      })

      const leftToWait = TARGET_TIME_MILLISECONDS - (Date.now() - startedAt)
      if (leftToWait > 0) {
        yield* Effect.promise(
          () =>
            new Promise<void>((resolve) => {
              setTimeout(resolve, leftToWait)
            })
        )
      }

      set(beginMarketplaceReadyNotificationFlowActionAtom)
      set(initializeKeyDerivationCountersActionAtom)
      set(sessionAtom, O.some(session))
      set(acceptLegalDocumentsAtLoginActionAtom)
      set(reportRegisteredActionAtom, {existingAccount})
    }).pipe(
      Effect.tapError((e) => {
        reportError('error', new Error('Error creating user at contact MS'), {
          e,
        })
        resetNavigationToIntroScreen()
        return Effect.succeed(undefined)
      })
    )
  }
)

const deleteUserAndResetFlowActionAtom = atom(
  null,
  (get, set, {session}: {session: Session}) => {
    return user
      .api({
        platform,
        clientSemver: version,
        clientVersion: versionCode,
        url: apiEnv.userMs,
        getUserSessionCredentials: () => session.sessionCredentials,
        isDeveloper: get(isDeveloperAtom),
        language: get(translationAtom).t('localeName'),
        appSource,
        deviceModel,
        osVersion,
      })
      .pipe(
        Effect.flatMap((userApi) => userApi.deleteUser()),
        Effect.tapError((e) => {
          reportError('error', new Error('Error deleting user in onboarding'), {
            e,
          })
          return Effect.fail(e)
        }),
        Effect.andThen(resetNavigationToIntroScreen)
      )
  }
)

export const finishLoginActionAtom = atom(
  null,
  (
    get,
    set,
    {
      verifyPhoneNumberResponse,
      privateKey,
      masterSeed,
      phoneNumber,
    }: {
      verifyPhoneNumberResponse: VerifyPhoneNumberResponse
      privateKey: KeyHolder.PrivateKeyHolder
      masterSeed: MasterSeed
      phoneNumber: E164PhoneNumber
    }
  ) => {
    const {t} = get(translationAtom)
    const api = get(apiAtom)

    return Effect.gen(function* (_) {
      const signature = yield* _(
        ecdsaSignE(privateKey.privateKeyPemBase64)(
          verifyPhoneNumberResponse.challenge
        )
      )

      const verifiedChallengeResponse = yield* _(
        api.user.verifyChallenge({
          userPublicKey: privateKey.publicKeyPemBase64,
          signature: Schema.decodeSync(EcdsaSignature)(signature),
        })
      )

      const {sessionNotificationToken} = yield* _(
        set(createVexlSecretAndSessionTokenActionAtom)
      )

      const session = yield* upgradeSession(
        {
          version: 1,
          sessionCredentials: {
            publicKey: privateKey.publicKeyPemBase64,
            hash: verifiedChallengeResponse.hash,
            signature: verifiedChallengeResponse.signature,
          },
          keyPairV2: undefined,
          phoneNumber,
          privateKey,
          sessionNotificationToken: Option.getOrUndefined(
            sessionNotificationToken
          ),
        },
        masterSeed
      )

      const contactApi = yield* _(
        contact.api({
          platform,
          clientVersion: versionCode,
          clientSemver: version,
          url: apiEnv.contactMs,
          getUserSessionCredentials: () => session.sessionCredentials,
          isDeveloper: get(isDeveloperAtom),
          language: get(translationAtom).t('localeName'),
          appSource,
        })
      )

      const userExists = yield* _(
        contactApi.checkUserExists({
          notifyExistingUserAboutLogin: true,
        })
      )

      set(reportExistingAccountActionAtom, userExists.exists)

      if (userExists.exists) {
        const confirmed = yield* _(
          set(globalDialogAtom, {
            title: t('loginFlow.userAlreadyExists'),
            subtitle: t('loginFlow.phoneNumberPreviouslyRegistered'),
            negativeButtonText: t('common.cancel'),
            positiveButtonText: t('common.continue'),
          })
        )

        if (confirmed) {
          yield* _(
            set(handleUserCreationActionAtom, {
              session,
              existingAccount: true,
            })
          )
        } else {
          yield* _(
            set(deleteUserAndResetFlowActionAtom, {
              session,
            })
          )
        }
      } else {
        yield* _(
          set(handleUserCreationActionAtom, {
            session,
            existingAccount: false,
          })
        )
      }

      set(defaultCurrencyBaseOnCountryCodeActionAtom)
    }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.as(true),
      Effect.catchAll((e) => {
        const a: (arg: typeof e) => Effect.Effect<void> = Match.type<
          typeof e
        >().pipe(
          Match.tag(
            'VerificationNotFoundError',
            (e): Effect.Effect<void> =>
              Effect.sync(() => {
                reportError('error', new Error('Verification not found'), {e})
                showErrorAlert({
                  title: t(
                    'loginFlow.verificationCode.errors.verificationNotFound'
                  ),
                  error: e,
                })
              })
          ),
          Match.tag(
            'UnableToGenerateSignatureError',
            (e): Effect.Effect<void> =>
              Effect.sync(() => {
                reportError(
                  'error',
                  new Error('Unable to generate signature'),
                  {
                    e,
                  }
                )
                showErrorAlert({
                  title: t(
                    'loginFlow.verificationCode.errors.challengeCouldNotBeGenerated'
                  ),
                })
              })
          ),
          Match.tag(
            'InvalidSignatureError',
            (e): Effect.Effect<void> =>
              Effect.sync(() => {
                reportError(
                  'error',
                  new Error(
                    'Public key or hash invalid while verifying challenge'
                  ),
                  {e}
                )
                showErrorAlert({
                  title: t(
                    'loginFlow.verificationCode.errors.challengeCouldNotBeGenerated'
                  ),
                })
              })
          ),
          Match.tag(
            'InvalidVerificationError',
            (e): Effect.Effect<void> =>
              Effect.sync(() => {
                reportError('error', new Error('Invalid verification error.'), {
                  e,
                })
                showErrorAlert({
                  title: t(
                    'loginFlow.verificationCode.errors.verificationExpired'
                  ),
                })
              })
          ),
          Match.tag(
            'CryptoError',
            (e): Effect.Effect<void> =>
              Effect.sync(() => {
                reportError('error', new Error('Crypto error.'), {
                  e,
                })
                showErrorAlert({
                  title: t('common.cryptoError'),
                })
              })
          ),
          Match.when(
            // Offline - don't report to Sentry. Other RequestError reasons and
            // ResponseError fall through to the generic handler below.
            {_tag: 'RequestError', reason: 'Transport'},
            (e): Effect.Effect<void> => {
              return Effect.sync(() => {
                showErrorAlert({
                  title: t(`common.NetworkError`),
                  error: e,
                })
              })
            }
          ),
          Match.tag(
            'UnexpectedServerError',
            'NotFoundError',
            'UnauthorizedError',
            'HttpApiDecodeError',
            'ParseError',
            (e): Effect.Effect<void> =>
              Effect.sync(() => {
                reportError('error', new Error(e._tag), {e})
                showErrorAlert({
                  title: t(`common.${e._tag}`),
                  error: e,
                })
              })
          ),
          Match.orElse(
            (e): Effect.Effect<void> =>
              Effect.sync(() => {
                reportError(
                  'error',
                  new Error('Unknown client error', {cause: e}),
                  {e}
                )
                showErrorAlert({
                  title: t(`common.UnknownClientError`),
                  error: e,
                })
              })
          )
        )

        return a(e).pipe(
          Effect.andThen(() => {
            resetNavigationToIntroScreen()
          }),
          Effect.as(false)
        )
      })
    )
  }
)
