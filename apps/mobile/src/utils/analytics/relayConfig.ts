import {isAnalyticsRelaysSignatureValid} from '@vexl-next/cryptography/src/operations/analyticsRelaysSignature'
import {OhttpKeyConfig} from '@vexl-next/cryptography/src/operations/ohttp.brand'
import {ServiceUrl} from '@vexl-next/rest-api/src/ServiceUrl.brand'
import {Duration, Effect, Option, Schema} from 'effect'
import {fetch} from 'expo/fetch'
import {atom} from 'jotai'
import bundledRelaysJson from '../../../../../analytics-relays.json'
import {atomWithParsedMmkvStorage} from '../atomUtils/atomWithParsedMmkvStorage'
import {apiPreset} from '../environment'
import {analyticsEnabledAtom} from './atoms'

const RELAYS_URL =
  'https://raw.githubusercontent.com/vexl-it/vexl/main/analytics-relays.json'
const REFRESH_INTERVAL = Duration.days(1)

const AnalyticsRelay = Schema.Struct({
  relayUrls: Schema.NonEmptyArray(ServiceUrl),
  gatewayKeyConfig: OhttpKeyConfig,
})
export type AnalyticsRelay = typeof AnalyticsRelay.Type

const PublicAnalyticsRelay = Schema.Struct({
  relayUrls: Schema.NonEmptyArray(
    ServiceUrl.pipe(Schema.filter((url) => url.startsWith('https://')))
  ),
  gatewayKeyConfig: OhttpKeyConfig,
})

/**
 * `analytics-relays.json` at the repo root. Old apps read it forever: only add fields,
 * and sign every change (`pnpm --filter @vexl-next/cryptography sign:analytics-relays`).
 */
export const AnalyticsRelaysFile = Schema.Struct({
  revision: Schema.NonNegativeInt,
  prod: Schema.optional(PublicAnalyticsRelay),
  stage: Schema.optional(PublicAnalyticsRelay),
})
type AnalyticsRelaysFile = typeof AnalyticsRelaysFile.Type

const bundledRelays = Schema.decodeUnknownOption(AnalyticsRelaysFile)(
  bundledRelaysJson
).pipe(Option.getOrElse((): AnalyticsRelaysFile => ({revision: 0})))

export const fetchedRelaysAtom = atomWithParsedMmkvStorage(
  'analyticsRelays',
  {},
  Schema.Struct({
    fetchedAt: Schema.optional(Schema.Number),
    file: Schema.optional(AnalyticsRelaysFile),
  })
)

const currentRelays = (fetched?: AnalyticsRelaysFile): AnalyticsRelaysFile =>
  fetched && fetched.revision > bundledRelays.revision ? fetched : bundledRelays

const localRelay = Schema.decodeUnknownOption(AnalyticsRelay)({
  relayUrls: [process.env.EXPO_PUBLIC_LOCAL_ANALYTICS_RELAY],
  gatewayKeyConfig: process.env.EXPO_PUBLIC_LOCAL_ANALYTICS_GATEWAY_KEY_CONFIG,
})

const signedRelayFile = Effect.tryPromise(async (signal) => {
  const response = await fetch(RELAYS_URL, {
    credentials: 'omit',
    redirect: 'error',
    signal,
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const json: unknown = await response.json()
  return json
}).pipe(
  Effect.filterOrFail((json) => isAnalyticsRelaysSignatureValid(json)),
  Effect.flatMap(Schema.decodeUnknown(AnalyticsRelaysFile)),
  Effect.timeout(Duration.seconds(10))
)

const relayFor = (file: AnalyticsRelaysFile): Option.Option<AnalyticsRelay> =>
  apiPreset === 'localEnv'
    ? localRelay
    : Option.fromNullable(apiPreset === 'prodEnv' ? file.prod : file.stage)

/** None disables uploads: there is no direct, non-relayed path. */
export const analyticsRelayAtom = atom((get) =>
  relayFor(currentRelays(get(fetchedRelaysAtom).file))
)

// A manual retry can use a newer key without persisting analytics state.
const recoveredRelaysAtom = atom<AnalyticsRelaysFile | undefined>(undefined)
const diagnosticRelaysAtom = atom((get) => {
  const current = currentRelays(get(fetchedRelaysAtom).file)
  const recovered = get(recoveredRelaysAtom)
  return recovered && recovered.revision > current.revision
    ? recovered
    : current
})
export const diagnosticRelayAtom = atom((get) =>
  relayFor(get(diagnosticRelaysAtom))
)
export const recoverDiagnosticRelayAtom = atom(null, (get, set) =>
  apiPreset === 'localEnv'
    ? Effect.void
    : signedRelayFile.pipe(
        Effect.tap((file) =>
          Effect.sync(() => {
            if (file.revision > get(diagnosticRelaysAtom).revision)
              set(recoveredRelaysAtom, file)
          })
        ),
        Effect.ignore
      )
)

/**
 * At most once a day, failed attempts included, and only for opted-in installs.
 * A fetched file replaces the relays only when it carries a valid signature and
 * a higher revision than the one in use; anything else keeps the previous relays.
 */
export const refreshAnalyticsRelaysActionAtom = atom(
  null,
  (get, set): Effect.Effect<void> => {
    const {fetchedAt} = get(fetchedRelaysAtom)
    if (
      apiPreset === 'localEnv' ||
      !get(analyticsEnabledAtom) ||
      (fetchedAt !== undefined &&
        Date.now() - fetchedAt < Duration.toMillis(REFRESH_INTERVAL))
    )
      return Effect.void

    set(fetchedRelaysAtom, (old) => ({...old, fetchedAt: Date.now()}))
    return signedRelayFile.pipe(
      Effect.filterOrFail(
        (file) =>
          file.revision > currentRelays(get(fetchedRelaysAtom).file).revision
      ),
      Effect.tap((file) =>
        Effect.sync(() => {
          set(fetchedRelaysAtom, (old) => ({...old, file}))
        })
      ),
      Effect.ignore
    )
  }
)
