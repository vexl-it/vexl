import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {TurnstileToken} from '@vexl-next/rest-api/src/services/user/contracts'
import {TestRequestHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Effect, Schema} from 'effect'
import {generateAndSignChallenge} from './utils/loginChalenge'
import {createVerificationMock} from './utils/mockedPreludeClient'
import {NodeTestingApp} from './utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from './utils/runPromiseInMockedEnvironment'

process.env.ENABLE_RATE_LIMITING_IN_DEVELOPMENT = 'true'
process.env.RATE_LIMIT_PER_IP_MULTIPLIER = '1'
process.env.SERVICE_NAME = 'User service - test'

it('limits login and deletion starts separately and still accepts issued codes', async () => {
  await runPromiseInMockedEnvironment(
    Effect.gen(function* () {
      yield* TestRequestHeaders.setHeaders({'cf-connecting-ip': 'test-client'})
      const client = yield* NodeTestingApp
      const headers = Schema.decodeSync(CommonHeaders)({
        'user-agent': 'Vexl/2 (1.0.0) IOS',
      })
      const phoneNumber = Schema.decodeSync(E164PhoneNumber)('+12025550123')
      const login = client.Login.initVerification({
        headers,
        payload: {phoneNumber, challenge: yield* generateAndSignChallenge},
      })
      const deletion = client.EraseUser.initEraseUser({
        headers,
        payload: {
          phoneNumber,
          turnstileToken: Schema.decodeSync(TurnstileToken)('test-token'),
        },
      })

      const loginCode = yield* login
      const deletionCode = yield* deletion
      expect((yield* Effect.flip(login))._tag).toBe('RateLimitedError')
      expect((yield* Effect.flip(deletion))._tag).toBe('RateLimitedError')
      expect(createVerificationMock).toHaveBeenCalledTimes(2)

      yield* client.Login.verifyCode({
        payload: {
          id: loginCode.verificationId,
          code: '123456',
          userPublicKey: generatePrivateKey().publicKeyPemBase64,
        },
      })
      yield* client.EraseUser.verifyAndEraseuser({
        payload: {verificationId: deletionCode.verificationId, code: '123456'},
      })
    })
  )
})
