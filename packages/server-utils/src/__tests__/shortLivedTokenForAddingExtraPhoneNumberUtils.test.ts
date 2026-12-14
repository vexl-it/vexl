import {cryptobox} from '@vexl-next/cryptography'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {
  ShortLivedTokenForAddingExtraPhoneNumber,
  ShortLivedTokenForAddingExtraPhoneNumberEncodedPayload,
} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {ShortLivedTokenForErasingUserOnContactService} from '@vexl-next/domain/src/general/ShortLivedTokenForErasingUserOnContactService'
import {unixMillisecondsFromNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {aesEncrpytE} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {UserDataShape} from '@vexl-next/rest-api/src/VexlAuthHeader'
import {Config, Effect, pipe, Schema} from 'effect'
import {ServerCrypto} from '../ServerCrypto'
import {cryptoConfig} from '../commonConfigs'
import {
  createShortLivedTokenForAddingExtraPhoneNumber,
  verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber,
} from '../shortLivedTokenForAddingExtraPhoneNumberUtils'
import {
  createShortLivedTokenForErasingUser,
  verifyAndDecodeShortLivedTokenForErasingUser,
} from '../shortLivedTokenForErasingUserUtils'

const runWithServerCrypto = async <A, E>(
  effectToRun: Effect.Effect<A, E, ServerCrypto>
): Promise<A> =>
  await Effect.runPromise(
    effectToRun.pipe(Effect.provide(ServerCrypto.layer(cryptoConfig)))
  )

const phoneHash = Schema.decodeSync(HashedPhoneNumber)('client-phone-hash')

const makePublicKeyV2 = Effect.promise(
  async () => (await cryptobox.generateKeyPair()).publicKey
)

describe('shortLivedTokenForAddingExtraPhoneNumberUtils', () => {
  it('round-trips a token bound to the caller publicKeyV2', async () => {
    await runWithServerCrypto(
      Effect.gen(function* () {
        const publicKeyV2 = yield* makePublicKeyV2
        const token = yield* createShortLivedTokenForAddingExtraPhoneNumber({
          phoneNumberHash: phoneHash,
          publicKeyV2,
        })

        const decoded =
          yield* verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber({
            token,
            expectedPublicKeyV2: publicKeyV2,
          })

        expect(decoded.phoneNumberHash).toBe(phoneHash)
        expect(decoded.publicKeyV2).toBe(publicKeyV2)
        expect(decoded.purpose).toBe('addExtraPhoneNumber')
      })
    )
  })

  it('rejects a token when publicKeyV2 does not match', async () => {
    await runWithServerCrypto(
      Effect.gen(function* () {
        const ownerKey = yield* makePublicKeyV2
        const otherKey = yield* makePublicKeyV2
        const token = yield* createShortLivedTokenForAddingExtraPhoneNumber({
          phoneNumberHash: phoneHash,
          publicKeyV2: ownerKey,
        })

        const error = yield* pipe(
          verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber({
            token,
            expectedPublicKeyV2: otherKey,
          }),
          Effect.flip
        )

        expect(error._tag).toBe(
          'BadShortLivedTokenForAddingExtraPhoneNumberError'
        )
        expect(error.reason).toBe('PublicKeyMismatch')
      })
    )
  })

  it('rejects an expired token', async () => {
    await runWithServerCrypto(
      Effect.gen(function* () {
        const crypto = yield* ServerCrypto
        const publicKeyV2 = yield* makePublicKeyV2
        const encodedPayload = yield* Schema.encode(
          ShortLivedTokenForAddingExtraPhoneNumberEncodedPayload
        )({
          purpose: 'addExtraPhoneNumber',
          phoneNumberHash: phoneHash,
          publicKeyV2,
          expiresAt: unixMillisecondsFromNow(-1000),
        })
        const signature = yield* crypto.cryptoBoxSign(encodedPayload)
        const token = Schema.decodeSync(
          ShortLivedTokenForAddingExtraPhoneNumber
        )(`${encodedPayload}.${signature}`)

        const error = yield* pipe(
          verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber({
            token,
            expectedPublicKeyV2: publicKeyV2,
          }),
          Effect.flip
        )

        expect(error.reason).toBe('Expired')
      })
    )
  })

  it('rejects an add-number token passed to the erase-user verifier', async () => {
    await runWithServerCrypto(
      Effect.gen(function* () {
        const publicKeyV2 = yield* makePublicKeyV2
        const addToken = yield* createShortLivedTokenForAddingExtraPhoneNumber({
          phoneNumberHash: phoneHash,
          publicKeyV2,
        })

        const error = yield* pipe(
          verifyAndDecodeShortLivedTokenForErasingUser(
            Schema.decodeSync(ShortLivedTokenForErasingUserOnContactService)(
              addToken
            )
          ),
          Effect.flip
        )

        expect(error._tag).toBe(
          'BadShortLivedTokenForErasingUserOnContactService'
        )
        expect(error.reason).toBe('CryptoError')
      })
    )
  })

  it('rejects an erase-user token, untagged legacy AES ciphertext, and a VexlAuthHeader payload', async () => {
    await runWithServerCrypto(
      Effect.gen(function* () {
        const crypto = yield* ServerCrypto
        const publicKeyV2 = yield* makePublicKeyV2

        const eraseToken = yield* createShortLivedTokenForErasingUser(phoneHash)
        const eraseError = yield* pipe(
          verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber({
            token: Schema.decodeSync(ShortLivedTokenForAddingExtraPhoneNumber)(
              eraseToken
            ),
            expectedPublicKeyV2: publicKeyV2,
          }),
          Effect.flip
        )
        expect(eraseError.reason).toBe('CryptoError')

        const {easKey} = yield* Config.unwrap(cryptoConfig)
        const untaggedLegacyAes = yield* aesEncrpytE(
          easKey,
          true
        )(
          JSON.stringify({
            purpose: 'addExtraPhoneNumber',
            phoneNumberHash: phoneHash,
            publicKeyV2,
            expiresAt: unixMillisecondsFromNow(60_000),
          })
        )
        const legacyError = yield* pipe(
          verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber({
            token: Schema.decodeSync(ShortLivedTokenForAddingExtraPhoneNumber)(
              untaggedLegacyAes
            ),
            expectedPublicKeyV2: publicKeyV2,
          }),
          Effect.flip
        )
        expect(legacyError.reason).toBe('CryptoError')

        const authData = yield* Schema.encode(UserDataShape)({
          pk: publicKeyV2,
          hash: phoneHash,
        })
        const authSignature = yield* crypto.cryptoBoxSign(authData)
        const authHeaderError = yield* pipe(
          verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber({
            token: Schema.decodeSync(ShortLivedTokenForAddingExtraPhoneNumber)(
              `${authData}.${authSignature}`
            ),
            expectedPublicKeyV2: publicKeyV2,
          }),
          Effect.flip
        )
        expect(authHeaderError.reason).toBe('CryptoError')
      })
    )
  })
})
