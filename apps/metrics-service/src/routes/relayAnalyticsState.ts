import {HttpApiBuilder} from '@effect/platform/index'
import {SqlClient} from '@effect/sql'
import {analyticsStateMaxAgeDays} from '@vexl-next/analytics-definitions/src/core'
import {
  decodeAnalyticsPayload,
  findAnalyticsDefinition,
} from '@vexl-next/analytics-definitions/src/registry'
import {decapsulateRequest} from '@vexl-next/cryptography/src/operations/ohttp'
import {OhttpGatewaySecret} from '@vexl-next/cryptography/src/operations/ohttp.brand'
import {
  type NotFoundError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {
  AnalyticsGatewayKeyUnavailableError,
  InvalidAnalyticsStateError,
  RelayedAnalyticsState,
} from '@vexl-next/rest-api/src/services/metrics/contracts'
import {DiagnosticReport} from '@vexl-next/rest-api/src/services/metrics/diagnostics'
import {MetricsApiSpecification} from '@vexl-next/rest-api/src/services/metrics/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {
  Array,
  type ConfigError,
  Effect,
  Option,
  Redacted,
  Schema,
} from 'effect/index'
import {createHash} from 'node:crypto'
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
  request: Uint8Array,
  diagnosticsOnly: boolean
): Effect.Effect<
  RelayedAnalyticsState | DiagnosticReport,
  | AnalyticsGatewayKeyUnavailableError
  | InvalidAnalyticsStateError
  | UnexpectedServerError
  | ConfigError.ConfigError
> =>
  Effect.gen(function* (_) {
    const gatewaySecrets = yield* _(
      analyticsOhttpGatewaySecretsConfig,
      Effect.map(
        Array.map((secret) => OhttpGatewaySecret.make(Redacted.value(secret)))
      )
    )
    const plaintext = yield* _(decapsulateRequest({gatewaySecrets, request}))
    return yield* _(
      Schema.decodeUnknown(
        Schema.parseJson(
          diagnosticsOnly
            ? DiagnosticReport
            : Schema.Union(DiagnosticReport, RelayedAnalyticsState)
        )
      )(new TextDecoder().decode(plaintext))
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

  return Effect.gen(function* (_) {
    const definition = yield* _(findAnalyticsDefinition(state.name))
    if (definition.kind !== state.kind) return yield* _(reject('kindMismatch'))
    const payload = yield* _(
      decodeAnalyticsPayload(state.name, state.schemaVersion, state.payload)
    )

    const today = yield* _(todayDay)
    const window = yield* _(analyticsWindowConfig)
    yield* _(
      checkAnalyticsStateDays({
        startDay: state.startDay,
        updatedDay: state.updatedDay,
        today,
        maxAgeDays: analyticsStateMaxAgeDays(definition, window),
        updatedDayPrecision:
          definition.kind === 'journey'
            ? definition.updatedDayPrecision
            : 'day',
        startDayPeriod:
          definition.kind === 'aggregation' ? definition.period : 'day',
      })
    )

    const metricsDb = yield* _(MetricsDbService)
    yield* _(
      metricsDb.upsertAnalyticsState({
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
    )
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

const storeDiagnostic = (
  report: DiagnosticReport
): Effect.Effect<void, UnexpectedServerError, SqlClient.SqlClient> =>
  Effect.gen(function* (_) {
    const sql = yield* _(SqlClient.SqlClient)
    const json = JSON.stringify(report)
    const digest = createHash('sha256').update(json).digest('hex')
    yield* _(
      sql`
        INSERT INTO
          diagnostic_reports (digest, report)
        VALUES
          (
            ${digest},
            ${json}::jsonb
          )
        ON CONFLICT (DAY, digest) DO UPDATE
        SET
          occurrences = diagnostic_reports.occurrences + 1
      `,
      Effect.mapError(
        () => new UnexpectedServerError({message: 'Diagnostic storage failed'})
      )
    )
  })

// Existing independent relays have a fixed upstream. Route by the encrypted
// schema there until they can target the dedicated gateway directly.
const receive = (
  payload: Uint8Array,
  diagnosticsOnly: boolean
): Effect.Effect<
  Uint8Array,
  | AnalyticsGatewayKeyUnavailableError
  | InvalidAnalyticsStateError
  | NotFoundError
  | UnexpectedServerError,
  SqlClient.SqlClient | MetricsDbService
> =>
  openRelayedState(payload, diagnosticsOnly).pipe(
    Effect.flatMap((value) =>
      Effect.gen(function* (_) {
        if ('diagnostic' in value) yield* _(storeDiagnostic(value))
        else yield* _(storeAnalyticsState(value))
      })
    ),
    Effect.as(new Uint8Array()),
    makeEndpointEffect
  )

export const relayAnalyticsState = HttpApiBuilder.handler(
  MetricsApiSpecification,
  'root',
  'relayAnalyticsState',
  ({payload}) => receive(payload, false)
)
export const relayDiagnostic = HttpApiBuilder.handler(
  MetricsApiSpecification,
  'root',
  'relayDiagnostic',
  ({payload}) => receive(payload, true)
)
