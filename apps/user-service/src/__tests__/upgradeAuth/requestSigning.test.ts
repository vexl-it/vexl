import {FetchHttpClient, HttpServer} from '@effect/platform'
import {VersionCode} from '@vexl-next/domain/src/utility/VersionCode.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {
  cryptoBoxSign,
  ecdsaSignE,
  generateV2KeyPair,
} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {ServiceUrl} from '@vexl-next/rest-api/src/ServiceUrl.brand'
import {AppSource} from '@vexl-next/rest-api/src/commonHeaders'
import {api} from '@vexl-next/rest-api/src/services/user'
import {
  DUMMY_KEY,
  createDummyAuthHeaders,
} from '@vexl-next/server-utils/src/tests/createDummyAuthHeaders'
import {Clock, Effect} from 'effect'
import {runPromiseInMockedEnvironment} from '../utils/runPromiseInMockedEnvironment'

process.env.REQUIRE_SIGNATURE_V2 = 'true'

it('requires the current key for enrollment and V2 for subsequent requests', async () => {
  const phoneClock = Clock.make()
  phoneClock.unsafeCurrentTimeMillis = () => Date.now() + 2 * 60 * 60 * 1000
  await runPromiseInMockedEnvironment(
    Effect.gen(function* () {
      const {address} = yield* HttpServer.HttpServer
      if (address._tag !== 'TcpAddress')
        return yield* Effect.die('Expected TCP server')
      const {hash, signature} = yield* createDummyAuthHeaders
      const credentials = {
        publicKey: DUMMY_KEY.publicKeyPemBase64,
        hash,
        signature,
      }
      const options = {
        url: ServiceUrl.make(`http://127.0.0.1:${address.port}`),
        clientVersion: VersionCode.make(1),
        clientSemver: VersionString.make('1.0.0'),
        isDeveloper: false,
        appSource: AppSource.make('test'),
        language: 'en',
      }
      const keys = yield* generateV2KeyPair()
      const v1Sign = ecdsaSignE(DUMMY_KEY.privateKeyPemBase64)
      const v2Sign = jest.fn(cryptoBoxSign(keys.privateKey))
      const enrollment = yield* api({
        ...options,
        platform: 'IOS',
        getUserSessionCredentials: () => ({
          ...credentials,
          signRequest: v1Sign,
        }),
      })
      const publicKeyV2 = keys.publicKey
      const {challenge} = yield* enrollment.initUpgradeAuth({publicKeyV2})
      const payload = {
        challenge,
        publicKeyV2,
        signature: yield* cryptoBoxSign(keys.privateKey)(challenge),
      }
      const unsigned = yield* api({
        ...options,
        platform: 'IOS',
        getUserSessionCredentials: () => credentials,
      })
      expect(
        yield* Effect.flip(unsigned.submitUpgradeAuth(payload))
      ).toMatchObject({_tag: 'UnauthorizedError'})

      const {vexlAuthHeader} = yield* enrollment.submitUpgradeAuth(payload)
      const client = yield* api({
        ...options,
        platform: 'IOS',
        getUserSessionCredentials: () => ({
          ...credentials,
          vexlAuthHeader,
          signRequest: v2Sign,
        }),
      })
      expect(yield* Effect.flip(enrollment.getBackupPublicKey())).toMatchObject(
        {_tag: 'UnauthorizedError'}
      )
      const read = client.getBackupPublicKey()
      const first = yield* read
      expect(yield* read).toEqual(first)
      // One clock correction on the first read, then the same offset works.
      expect(v2Sign).toHaveBeenCalledTimes(3)
    }).pipe(Effect.provide(FetchHttpClient.layer), Effect.withClock(phoneClock))
  )
})
