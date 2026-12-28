import {HttpClientRequest, HttpServerRequest} from '@effect/platform'
import {
  cryptoBoxSign,
  generateV2KeyPair,
} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {
  RequestSigner,
  signRequest,
} from '@vexl-next/rest-api/src/requestSignature'
import {Effect, Option} from 'effect'
import {type RedisService} from '../RedisService'
import {DUMMY_KEY} from '../tests/createDummyAuthHeaders'
import {mockedRedisLayer} from '../tests/mockedRedisLayer'
import {verifyRequestSignature} from '../verifyRequestSignature'

it('binds the JSON body and encoded query and accepts a signed request only once, even during rollout', async () => {
  await Effect.runPromise(
    Effect.gen(function* () {
      const keys = yield* generateV2KeyPair()
      const body = {text: 'příliš'}
      const signed = yield* HttpClientRequest.post(
        'https://example.test/items'
      ).pipe(
        HttpClientRequest.setHeader('signature', 'test'),
        HttpClientRequest.appendUrlParam('q', 'a + b'),
        HttpClientRequest.bodyUnsafeJson(body),
        signRequest('test'),
        Effect.provideService(RequestSigner, {
          sign: cryptoBoxSign(keys.privateKey),
          clockOffsetMs: 0,
        })
      )
      const url = Option.getOrThrow(HttpClientRequest.toUrl(signed))
      const verify = (
        target: URL,
        payload: typeof body
      ): Effect.Effect<void, unknown, RedisService> =>
        verifyRequestSignature({
          service: 'test',
          user: {
            publicKey: DUMMY_KEY.publicKeyPemBase64,
            publicKeyV2: Option.some(keys.publicKey),
          },
          required: false,
          enrollment: false,
        }).pipe(
          Effect.provideService(
            HttpServerRequest.HttpServerRequest,
            HttpServerRequest.fromWeb(
              new Request(target, {
                method: 'POST',
                headers: signed.headers,
                body: JSON.stringify(payload),
              })
            )
          )
        )
      expect(yield* Effect.flip(verify(url, {text: 'changed'}))).toMatchObject({
        _tag: 'UnauthorizedError',
      })
      expect(
        yield* Effect.flip(verify(new URL('?q=other', url), body))
      ).toMatchObject({_tag: 'UnauthorizedError'})
      yield* verify(url, body)
      expect(yield* Effect.flip(verify(url, body))).toMatchObject({
        _tag: 'UnauthorizedError',
      })
    }).pipe(Effect.provide(mockedRedisLayer))
  )
})
