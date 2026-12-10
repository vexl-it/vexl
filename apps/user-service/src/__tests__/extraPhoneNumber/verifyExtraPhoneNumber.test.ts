import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {type PublicKeyV2} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {generateKeyPair} from '@vexl-next/cryptography/src/operations/cryptobox'
import {UnauthorizedError} from '@vexl-next/domain/src/general/commonErrors'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {makeCommonAndSecurityHeaders} from '@vexl-next/rest-api/src/apiSecurity'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {
  type InitPhoneVerificationResponse,
  UnableToVerifySmsCodeError,
  VerificationNotFoundError,
} from '@vexl-next/rest-api/src/services/user/contracts'
import {
  UserDataShape,
  VexlAuthHeader,
} from '@vexl-next/rest-api/src/VexlAuthHeader'
import {hashPhoneNumber} from '@vexl-next/server-utils/src/generateUserAuthData'
import {ServerCrypto} from '@vexl-next/server-utils/src/ServerCrypto'
import {verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/server-utils/src/shortLivedTokenForAddingExtraPhoneNumberUtils'
import {createDummyAuthHeadersForUser} from '@vexl-next/server-utils/src/tests/createDummyAuthHeaders'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Effect, Schema} from 'effect'
import {commonHeaders} from '../utils/createTestCommonAndSecurityHeaders'
import {generateAndSignChallenge} from '../utils/loginChalenge'
import {checkVerificationMock} from '../utils/mockedPreludeClient'
import {NodeTestingApp} from '../utils/NodeTestingApp'
import {
  disposeRuntime,
  type MockedContexts,
  runPromiseInMockedEnvironment,
  startRuntime,
} from '../utils/runPromiseInMockedEnvironment'

beforeAll(startRuntime)
afterAll(disposeRuntime)

beforeEach(() => {
  checkVerificationMock.mockClear()
})

const mainPhoneNumber = Schema.decodeSync(E164PhoneNumber)('+420733333333')
const extraPhoneNumber = Schema.decodeSync(E164PhoneNumber)('+420733333334')

const initVerification = (
  phoneNumber: E164PhoneNumber
): Effect.Effect<InitPhoneVerificationResponse, unknown, MockedContexts> =>
  Effect.gen(function* (_) {
    const client = yield* _(NodeTestingApp)
    return yield* _(
      client.Login.initVerification({
        headers: Schema.decodeSync(CommonHeaders)({
          'user-agent': 'Vexl/2 (1.0.0) IOS',
        }),
        payload: {
          challenge: yield* _(generateAndSignChallenge),
          phoneNumber,
        },
      })
    )
  })

const makeHeaders = (
  publicKeyV2?: PublicKeyV2
): Effect.Effect<
  ReturnType<typeof makeCommonAndSecurityHeaders>,
  unknown,
  ServerCrypto
> =>
  Effect.gen(function* (_) {
    const authHeaders = yield* _(
      createDummyAuthHeadersForUser({
        phoneNumber: mainPhoneNumber,
        publicKey: generatePrivateKey().publicKeyPemBase64,
      })
    )
    const vexlAuthHeader = publicKeyV2
      ? yield* _(
          Schema.encode(UserDataShape)({
            hash: authHeaders.hash,
            pk: publicKeyV2,
          }),
          Effect.flatMap((data) =>
            ServerCrypto.pipe(
              Effect.flatMap((crypto) => crypto.cryptoBoxSign(data)),
              Effect.flatMap((signature) =>
                Schema.decode(VexlAuthHeader)(`VexlAuth ${data}.${signature}`)
              )
            )
          )
        )
      : undefined

    return makeCommonAndSecurityHeaders(
      () => ({
        publicKey: authHeaders['public-key'],
        hash: authHeaders.hash,
        signature: authHeaders.signature,
        vexlAuthHeader,
      }),
      commonHeaders
    )
  })

const generatePublicKeyV2 = Effect.promise(generateKeyPair).pipe(
  Effect.map(({publicKey}) => publicKey)
)

describe('verifyExtraPhoneNumber', () => {
  it('returns a token bound to the publicKeyV2 of the caller', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const client = yield* _(NodeTestingApp)
        const publicKeyV2 = yield* _(generatePublicKeyV2)
        const {verificationId} = yield* _(initVerification(extraPhoneNumber))

        const {hash, token} = yield* _(
          client.ExtraPhoneNumber.verifyExtraPhoneNumber({
            payload: {id: verificationId, code: '123456'},
            headers: yield* _(makeHeaders(publicKeyV2)),
          })
        )

        expect(hash).toEqual(yield* _(hashPhoneNumber(extraPhoneNumber)))
        const decoded = yield* _(
          verifyAndDecodeShortLivedTokenForAddingExtraPhoneNumber({
            token,
            expectedPublicKeyV2: publicKeyV2,
          })
        )
        expect(decoded.phoneNumberHash).toEqual(hash)
        expect(decoded.publicKeyV2).toEqual(publicKeyV2)
      })
    )
  })

  it('rejects callers without publicKeyV2 and keeps the verification', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const client = yield* _(NodeTestingApp)
        const {verificationId} = yield* _(initVerification(extraPhoneNumber))
        const payload = {id: verificationId, code: '123456'}

        expectErrorResponse(UnauthorizedError)(
          yield* _(
            client.ExtraPhoneNumber.verifyExtraPhoneNumber({
              payload,
              headers: yield* _(makeHeaders()),
            }),
            Effect.either
          )
        )

        const publicKeyV2 = yield* _(generatePublicKeyV2)
        const {token} = yield* _(
          client.ExtraPhoneNumber.verifyExtraPhoneNumber({
            payload,
            headers: yield* _(makeHeaders(publicKeyV2)),
          })
        )
        expect(token).toBeDefined()
      })
    )
  })

  it('rejects a wrong code', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const client = yield* _(NodeTestingApp)
        const {verificationId} = yield* _(initVerification(extraPhoneNumber))

        checkVerificationMock.mockReturnValueOnce(
          Effect.fail(
            new UnableToVerifySmsCodeError({
              reason: 'BadCode',
              status: 400,
              code: '100104',
            })
          )
        )

        expectErrorResponse(UnableToVerifySmsCodeError)(
          yield* _(
            client.ExtraPhoneNumber.verifyExtraPhoneNumber({
              payload: {id: verificationId, code: '654321'},
              headers: yield* _(makeHeaders(yield* _(generatePublicKeyV2))),
            }),
            Effect.either
          )
        )
      })
    )
  })

  it('consumes the verification', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const client = yield* _(NodeTestingApp)
        const {verificationId} = yield* _(initVerification(extraPhoneNumber))
        const payload = {id: verificationId, code: '123456'}
        const headers = yield* _(makeHeaders(yield* _(generatePublicKeyV2)))

        yield* _(
          client.ExtraPhoneNumber.verifyExtraPhoneNumber({payload, headers})
        )

        expectErrorResponse(VerificationNotFoundError)(
          yield* _(
            client.ExtraPhoneNumber.verifyExtraPhoneNumber({payload, headers}),
            Effect.either
          )
        )
      })
    )
  })
})
