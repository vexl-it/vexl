import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {ecdsaSign} from '@vexl-next/cryptography/src/operations/ecdsa'
import {UnauthorizedError} from '@vexl-next/domain/src/general/commonErrors'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {EcdsaSignature} from '@vexl-next/generic-utils/src/effect-helpers/EcdsaSignature.brand'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {
  type GetBackupKeyPairResponse,
  type InitPhoneVerificationResponse,
  UnableToVerifySmsCodeError,
  VerificationNotFoundError,
} from '@vexl-next/rest-api/src/services/user/contracts'
import {createDummyAuthHeadersForUser} from '@vexl-next/server-utils/src/tests/createDummyAuthHeaders'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Array, Effect, Either, pipe, Schema} from 'effect'
import {makeTestCommonAndSecurityHeaders} from '../utils/createTestCommonAndSecurityHeaders'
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

const phoneNumber = Schema.decodeSync(E164PhoneNumber)('+420733333333')
const otherPhoneNumber = Schema.decodeSync(E164PhoneNumber)('+420733333334')

const initVerification = (
  forPhoneNumber: E164PhoneNumber
): Effect.Effect<InitPhoneVerificationResponse, unknown, MockedContexts> =>
  Effect.gen(function* () {
    const client = yield* NodeTestingApp
    return yield* client.Login.initVerification({
      headers: Schema.decodeSync(CommonHeaders)({
        'user-agent': 'Vexl/2 (1.0.0) IOS',
      }),
      payload: {
        challenge: yield* generateAndSignChallenge,
        phoneNumber: forPhoneNumber,
      },
    })
  })

const login = (
  forPhoneNumber: E164PhoneNumber
): Effect.Effect<
  ReturnType<typeof makeTestCommonAndSecurityHeaders>,
  unknown,
  MockedContexts
> =>
  Effect.gen(function* () {
    const client = yield* NodeTestingApp
    const {verificationId} = yield* initVerification(forPhoneNumber)
    const keypair = generatePrivateKey()

    const {challenge} = yield* client.Login.verifyCode({
      payload: {
        userPublicKey: keypair.publicKeyPemBase64,
        id: verificationId,
        code: '123456',
      },
    })
    const {hash, signature} = yield* client.Login.verifyChallenge({
      payload: {
        userPublicKey: keypair.publicKeyPemBase64,
        signature: pipe(
          ecdsaSign({challenge, privateKey: keypair.privateKeyPemBase64}),
          Schema.decodeSync(EcdsaSignature)
        ),
      },
    })

    return makeTestCommonAndSecurityHeaders({
      'public-key': keypair.publicKeyPemBase64,
      hash,
      signature,
    })
  })

const getBackupKeyPair = (
  forPhoneNumber: E164PhoneNumber
): Effect.Effect<GetBackupKeyPairResponse, unknown, MockedContexts> =>
  Effect.gen(function* () {
    const client = yield* NodeTestingApp
    const {verificationId} = yield* initVerification(forPhoneNumber)
    return yield* client.Backup.getBackupKeyPair({
      payload: {id: verificationId, code: '123456'},
    })
  })

describe('backup keys', () => {
  it('returns the public key of the key pair released after phone verification', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp
        const headers = yield* login(phoneNumber)

        const {publicKey} = yield* client.Backup.getBackupPublicKey({headers})
        const {keyPair} = yield* getBackupKeyPair(phoneNumber)

        expect(keyPair.publicKey).toEqual(publicKey)
        expect(keyPair.privateKey).toBeDefined()
      })
    )
  })

  it('derives different keys for different phone numbers', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const {keyPair} = yield* getBackupKeyPair(phoneNumber)
        const {keyPair: otherKeyPair} =
          yield* getBackupKeyPair(otherPhoneNumber)

        expect(otherKeyPair.publicKey).not.toEqual(keyPair.publicKey)
      })
    )
  })

  it('rejects public key requests without a valid session', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp
        const publicKey = generatePrivateKey().publicKeyPemBase64
        const authHeaders = yield* createDummyAuthHeadersForUser({
          phoneNumber,
          publicKey,
        })
        const {signature: otherNumberSignature} =
          yield* createDummyAuthHeadersForUser({
            phoneNumber: otherPhoneNumber,
            publicKey,
          })

        expectErrorResponse(UnauthorizedError)(
          yield* pipe(
            client.Backup.getBackupPublicKey({
              headers: makeTestCommonAndSecurityHeaders({
                ...authHeaders,
                signature: otherNumberSignature,
              }),
            }),
            Effect.either
          )
        )
      })
    )
  })

  it('rejects a wrong code', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp
        const {verificationId} = yield* initVerification(phoneNumber)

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
          yield* pipe(
            client.Backup.getBackupKeyPair({
              payload: {id: verificationId, code: '654321'},
            }),
            Effect.either
          )
        )

        const {keyPair} = yield* client.Backup.getBackupKeyPair({
          payload: {id: verificationId, code: '123456'},
        })
        expect(keyPair.privateKey).toBeDefined()
      })
    )
  })

  it('lets only one of concurrent requests with the same code through', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp
        const {verificationId} = yield* initVerification(phoneNumber)
        const payload = {id: verificationId, code: '123456'}

        // Delay the code check so both requests read the state before either claims it.
        const slowValidCheck = (): ReturnType<typeof checkVerificationMock> =>
          Effect.delay(Effect.succeed('valid'), '50 millis')
        checkVerificationMock
          .mockImplementationOnce(slowValidCheck)
          .mockImplementationOnce(slowValidCheck)

        const [backupResult, loginResult] = yield* Effect.all(
          [
            Effect.either(client.Backup.getBackupKeyPair({payload})),
            Effect.either(
              client.Login.verifyCode({
                payload: {
                  ...payload,
                  userPublicKey: generatePrivateKey().publicKeyPemBase64,
                },
              })
            ),
          ],
          {concurrency: 'unbounded'}
        )

        expect(checkVerificationMock).toHaveBeenCalledTimes(2)
        expect(Array.getRights([backupResult, loginResult])).toHaveLength(1)
        expectErrorResponse(VerificationNotFoundError)(
          Either.isLeft(backupResult) ? backupResult : loginResult
        )
      })
    )
  })

  it('consumes the verification', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const client = yield* NodeTestingApp
        const {verificationId} = yield* initVerification(phoneNumber)
        const payload = {id: verificationId, code: '123456'}

        yield* client.Backup.getBackupKeyPair({payload})

        expectErrorResponse(VerificationNotFoundError)(
          yield* pipe(client.Backup.getBackupKeyPair({payload}), Effect.either)
        )
        expectErrorResponse(VerificationNotFoundError)(
          yield* pipe(
            client.Login.verifyCode({
              payload: {
                ...payload,
                userPublicKey: generatePrivateKey().publicKeyPemBase64,
              },
            }),
            Effect.either
          )
        )
      })
    )
  })
})
