import {FetchHttpClient} from '@effect/platform'
import {ServiceUrl} from '@vexl-next/rest-api/src/ServiceUrl.brand'
import {api} from '@vexl-next/rest-api/src/services/user'
import {type InitEraseUserRequest} from '@vexl-next/rest-api/src/services/user/contracts'
import {Effect, Schema} from 'effect'
import {headers} from 'next/headers'
import {isIP} from 'node:net'
import {apiMeta, getEnvPreset, userSessionCredentials} from './apiCommon'

export async function createUserPublicApi(url = getEnvPreset().userMs) {
  return await api({
    url,
    ...apiMeta,
    deviceModel: 'web',
    osVersion: 'web',
    getUserSessionCredentials: () => userSessionCredentials,
  }).pipe(Effect.provide(FetchHttpClient.layer), Effect.runPromise)
}

const internalServiceUrl = ServiceUrl.pipe(
  Schema.pattern(/^http:\/\/[a-z0-9-]+\.[a-z0-9-]+\.svc\.cluster\.local:8080$/)
)

export async function startAccountDeletion(request: InitEraseUserRequest) {
  const internalUrl = process.env.USER_API_INTERNAL_URL
  if (internalUrl === undefined) {
    const client = await createUserPublicApi()
    return await Effect.runPromise(Effect.either(client.initEraseUser(request)))
  }

  const ip = (await headers()).get('cf-connecting-ip')
  if (!ip || !isIP(ip) || ip.includes('%')) return undefined

  const client = await createUserPublicApi(
    Schema.decodeUnknownSync(internalServiceUrl)(internalUrl)
  )
  return await Effect.runPromise(
    client.initEraseUser(request).pipe(
      Effect.provideService(FetchHttpClient.RequestInit, {
        headers: {'cf-connecting-ip': ip},
        redirect: 'error',
      }),
      Effect.either
    )
  )
}
