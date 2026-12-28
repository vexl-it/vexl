import {HttpClientError, HttpClientRequest} from '@effect/platform'
import {sensitiveHeaders} from '@vexl-next/rest-api/src/constants'
import {Array} from 'effect'
import safeToJson from './safeToJson'

it('keeps session headers out of stored request errors without changing the request', () => {
  const request = HttpClientRequest.get('https://example.test').pipe(
    HttpClientRequest.setHeaders(
      Object.fromEntries(
        Array.map(sensitiveHeaders, (name) => [name, 'private-value'])
      )
    )
  )
  const error = new HttpClientError.RequestError({request, reason: 'Transport'})

  const log = safeToJson({error})

  expect(log).toContain('Transport')
  expect(log).not.toContain('private-value')
  expect(request.headers['signature-v2']).toBe('private-value')
})
