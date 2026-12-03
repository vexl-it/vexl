import {FetchHttpClient, HttpApiClient} from '@effect/platform'
import {PlatformName} from '@vexl-next/domain/src/utility/PlatformName'
import {VersionCode} from '@vexl-next/domain/src/utility/VersionCode.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {
  AppSource,
  makeCommonHeaders,
} from '@vexl-next/rest-api/src/commonHeaders'
import {ContentInternalApiSpecification} from '@vexl-next/rest-api/src/services/content/internalSpecification'
import {ContentApiSpecification} from '@vexl-next/rest-api/src/services/content/specification'
import {Effect, Option, Schema} from 'effect'

const contentInternalClient = HttpApiClient.make(
  ContentInternalApiSpecification,
  {baseUrl: '/api/proxy/content-internal'}
).pipe(Effect.provide(FetchHttpClient.layer))

export const makeContentAdminClient = () =>
  Effect.map(contentInternalClient, (client) => client.VexlProductNotifications)

export const makeCmsAdminClient = () =>
  Effect.map(contentInternalClient, (client) => client.Cms)

export const makeLegalDocumentsAdminClient = () =>
  Effect.map(contentInternalClient, (client) => client.LegalDocuments)

export type CmsAdminClient = Effect.Effect.Success<
  ReturnType<typeof makeCmsAdminClient>
>

export const makeContentClient = () =>
  HttpApiClient.make(ContentApiSpecification, {
    baseUrl: '/api/proxy/content',
  }).pipe(
    Effect.map((client) => client.VexlProductNotifications),
    Effect.provide(FetchHttpClient.layer)
  )

export const makeBackofficeCommonHeaders = () =>
  makeCommonHeaders({
    appSource: Schema.decodeSync(AppSource)('backoffice'),
    versionCode: Schema.decodeSync(VersionCode)(1),
    semver: Schema.decodeSync(VersionString)('0.0.0'),
    platform: Schema.decodeSync(PlatformName)('WEB'),
    isDeveloper: true,
    language: 'en',
    deviceModel: Option.none(),
    osVersion: Option.none(),
    prefix: Option.none(),
  })
