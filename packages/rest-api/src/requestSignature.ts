import {HttpClientError, HttpClientRequest} from '@effect/platform'
import {getCrypto} from '@vexl-next/cryptography/src/getCrypto'
import {sha256} from '@vexl-next/cryptography/src/operations/sha'
import {type CryptoError} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {Clock, Context, Effect, Option} from 'effect'
import {
  HEADER_AUTHORIZATION,
  HEADER_HASH,
  HEADER_PUBLIC_KEY,
  HEADER_SIGNATURE,
  HEADER_SIGNATURE_V2,
} from './constants'

export class RequestSigner extends Context.Tag('VexlRequestSigner')<
  RequestSigner,
  {
    sign: (message: string) => Effect.Effect<string, CryptoError>
    clockOffsetMs: number
  }
>() {}

export function requestSignatureMessage({
  service,
  method,
  target,
  headers,
  body,
  timestamp,
  nonce,
}: {
  service: string
  method: string
  target: string
  headers: Readonly<Record<string, string>>
  body: string | Uint8Array
  timestamp: string
  nonce: string
}): string {
  const credentials = [
    headers[HEADER_PUBLIC_KEY],
    headers[HEADER_HASH],
    headers[HEADER_SIGNATURE],
    headers[HEADER_AUTHORIZATION],
  ]
  return JSON.stringify([
    'vexl-request-v2',
    service,
    method,
    target,
    sha256(JSON.stringify(credentials)),
    getCrypto().createHash('sha256').update(body).digest('base64'),
    timestamp,
    nonce,
  ])
}

export const signRequest =
  (service: string) =>
  (
    request: HttpClientRequest.HttpClientRequest
  ): Effect.Effect<
    HttpClientRequest.HttpClientRequest,
    HttpClientError.RequestError
  > =>
    Effect.gen(function* () {
      const signer = yield* Effect.serviceOption(RequestSigner)
      if (Option.isNone(signer) || !request.headers[HEADER_SIGNATURE])
        return request

      const url = HttpClientRequest.toUrl(request)
      const error = (): HttpClientError.RequestError =>
        new HttpClientError.RequestError({
          request,
          reason: 'Encode',
          description: 'Unable to sign request',
        })
      if (
        Option.isNone(url) ||
        (request.body._tag !== 'Empty' && request.body._tag !== 'Uint8Array')
      ) {
        return yield* Effect.fail(error())
      }
      const timestamp = String(
        (yield* Clock.currentTimeMillis) + signer.value.clockOffsetMs
      )
      const nonce = getCrypto().randomBytes(16).toString('hex')
      const message = requestSignatureMessage({
        service,
        method: request.method,
        target: url.value.pathname + url.value.search,
        headers: request.headers,
        body: request.body._tag === 'Empty' ? '' : request.body.body,
        timestamp,
        nonce,
      })
      const signature = yield* signer.value
        .sign(message)
        .pipe(Effect.mapError(error))
      return HttpClientRequest.setHeader(
        request,
        HEADER_SIGNATURE_V2,
        `${timestamp}.${nonce}.${signature}`
      )
    })
