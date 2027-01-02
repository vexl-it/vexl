import {FetchHttpClient} from '@effect/platform'
import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {PlatformName} from '@vexl-next/domain/src/utility/PlatformName'
import {VersionCode} from '@vexl-next/domain/src/utility/VersionCode.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {EcdsaSignature} from '@vexl-next/generic-utils/src/effect-helpers/EcdsaSignature.brand'
import {AppSource} from '@vexl-next/rest-api/src/commonHeaders'
import {ServiceUrl} from '@vexl-next/rest-api/src/ServiceUrl.brand'
import {Effect, Schema} from 'effect'
import {headers} from 'next/headers'
import {isIP} from 'node:net'

const userSessionCredentials = {
  hash: Schema.decodeUnknownSync(HashedPhoneNumber)('dummy'),
  publicKey: Schema.decodeUnknownSync(PublicKeyPemBase64)('dummy'),
  signature: Schema.decodeUnknownSync(EcdsaSignature)('dummy'),
}

const apiMeta = {
  appSource: Schema.decodeUnknownSync(AppSource)('web-app'),
  clientSemver: Schema.decodeUnknownSync(VersionString)('0.0.1'),
  clientVersion: Schema.decodeUnknownSync(VersionCode)(0),
  isDeveloper: false,
  deviceModel: 'web',
  osVersion: 'web',
  getUserSessionCredentials: () => userSessionCredentials,
  language: 'en',
  platform: Schema.decodeUnknownSync(PlatformName)('WEB'),
}

export async function createWebApis() {
  const ip = (await headers()).get('cf-connecting-ip')
  if (!ip || !isIP(ip) || ip.includes('%')) {
    console.warn('Missing or invalid Cloudflare visitor address')
    return undefined
  }

  const [{userUrl, contactUrl}, User, Contact] = await Promise.all([
    import('./internalApiUrls.mjs'),
    import('@vexl-next/rest-api/src/services/user'),
    import('@vexl-next/rest-api/src/services/contact'),
  ])
  const decodeUrl = Schema.decodeUnknownSync(ServiceUrl)
  return await Effect.all({
    user: User.api({...apiMeta, url: decodeUrl(userUrl)}),
    contact: Contact.api({...apiMeta, url: decodeUrl(contactUrl)}),
  }).pipe(
    Effect.provide(FetchHttpClient.layer),
    Effect.provideService(FetchHttpClient.RequestInit, {
      headers: {'cf-connecting-ip': ip},
      redirect: 'error',
    }),
    Effect.runPromise
  )
}
