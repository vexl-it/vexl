import {HttpApiBuilder} from '@effect/platform/index'
import {analyticsStateMaxAgeDays} from '@vexl-next/analytics-definitions/src/core'
import {
  decodeAnalyticsPayload,
  findAnalyticsDefinition,
} from '@vexl-next/analytics-definitions/src/registry'
import {decapsulateRequest} from '@vexl-next/cryptography/src/operations/ohttp'
import {OhttpGatewaySecret} from '@vexl-next/cryptography/src/operations/ohttp.brand'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {
  AnalyticsGatewayKeyUnavailableError,
  InvalidAnalyticsStateError,
  RelayedAnalyticsState,
} from '@vexl-next/rest-api/src/services/metrics/contracts'
import {MetricsApiSpecification} from '@vexl-next/rest-api/src/services/metrics/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {
  Array,
  type ConfigError,
  Effect,
  Option,
  pipe,
  Redacted,
  Schema,
} from 'effect/index'
import {
  analyticsOhttpGatewaySecretsConfig,
  analyticsWindowConfig,
} from '../configs'
import {MetricsDbService} from '../db/MetricsDbService'
import {
  checkAnalyticsStateDays,
  countryPrefixColumnOf,
  releaseLineOf,
  todayDay,
} from '../utils/analyticsStateRules'

const openRelayedState = (
  request: Uint8Array
): Effect.Effect<
  RelayedAnalyticsState,
  | AnalyticsGatewayKeyUnavailableError
  | InvalidAnalyticsStateError
  | UnexpectedServerError
  | ConfigError.ConfigError
> =>
  Effect.gen(function* () {
    const gatewaySecrets = yield* pipe(
      analyticsOhttpGatewaySecretsConfig,
      Effect.map(
        Array.map((secret) => OhttpGatewaySecret.make(Redacted.value(secret)))
      )
    )
    const plaintext = yield* decapsulateRequest({gatewaySecrets, request})
    return yield* Schema.decodeUnknown(Schema.parseJson(RelayedAnalyticsState))(
      new TextDecoder().decode(plaintext)
    )
  }).pipe(
    Effect.catchTags({
      OhttpUnknownKeyError: ({keyId}) =>
        Effect.logWarning('Analytics request for unknown gateway key', {
          keyId,
        }).pipe(Effect.zipRight(new AnalyticsGatewayKeyUnavailableError())),
      OhttpDecapsulationError: (e) =>
        Effect.logWarning('Rejected analytics request', {
          reason: e._tag,
        }).pipe(
          Effect.zipRight(new InvalidAnalyticsStateError({message: e._tag}))
        ),
      ParseError: (e) =>
        Effect.logWarning('Rejected analytics request', {
          reason: e._tag,
        }).pipe(
          Effect.zipRight(new InvalidAnalyticsStateError({message: e._tag}))
        ),
      OhttpInvalidKeyError: (cause) =>
        new UnexpectedServerError({message: 'Bad gateway secrets', cause}),
    })
  )

const storeAnalyticsState = ({
  client,
  state,
}: RelayedAnalyticsState): Effect.Effect<
  void,
  InvalidAnalyticsStateError | UnexpectedServerError | ConfigError.ConfigError,
  MetricsDbService
> => {
  const reject = (
    reason: string
  ): Effect.Effect<never, InvalidAnalyticsStateError> =>
    Effect.logWarning('Rejected analytics state', {
      name: state.name,
      reason,
    }).pipe(Effect.zipRight(new InvalidAnalyticsStateError({message: reason})))

  return Effect.gen(function* () {
    const definition = yield* findAnalyticsDefinition(state.name)
    if (definition.kind !== state.kind) return yield* reject('kindMismatch')
    const payload = yield* decodeAnalyticsPayload(
      state.name,
      state.schemaVersion,
      state.payload
    )

    const today = yield* todayDay
    const window = yield* analyticsWindowConfig
    yield* checkAnalyticsStateDays({
      startDay: state.startDay,
      updatedDay: state.updatedDay,
      today,
      maxAgeDays: analyticsStateMaxAgeDays(definition, window),
      updatedDayPrecision:
        definition.kind === 'journey' ? definition.updatedDayPrecision : 'day',
      startDayPeriod:
        definition.kind === 'aggregation' ? definition.period : 'day',
    })

    const metricsDb = yield* MetricsDbService
    yield* metricsDb.upsertAnalyticsState({
      id: state.id,
      kind: state.kind,
      name: state.name,
      schemaVersion: state.schemaVersion,
      revision: state.revision,
      startDay: state.startDay,
      updatedDay: state.updatedDay,
      payload,
      appPlatform: client.platform,
      appMajorVersion: releaseLineOf(Option.some(client.semver)),
      countryPrefix: countryPrefixColumnOf(
        definition.storeCountry,
        client.prefix
      ),
    })
  }).pipe(
    Effect.catchTags({
      UnknownAnalyticsDefinitionError: (e) => reject(e._tag),
      AnalyticsSchemaVersionMismatchError: (e) => reject(e._tag),
      ParseError: (e) => reject(e._tag),
      AnalyticsStateConflictError: (e) => reject(e._tag),
      AnalyticsDayRuleError: (e) => reject(e.rule),
    })
  )
}

export const relayAnalyticsState = HttpApiBuilder.handler(
  MetricsApiSpecification,
  'root',
  'relayAnalyticsState',
  ({payload}) =>
    openRelayedState(payload).pipe(
      Effect.flatMap(storeAnalyticsState),
      Effect.as(new Uint8Array()),
      makeEndpointEffect
    )
)
