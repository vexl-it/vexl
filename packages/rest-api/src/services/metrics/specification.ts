import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
} from '@effect/platform/index'
import {
  NotFoundError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {CommonHeaders} from '../../commonHeaders'
import {MaxExpectedDailyCall} from '../../MaxExpectedDailyCountAnnotation'
import {NoContentResponse} from '../../NoContentResponse.brand'
import {RateLimitingMiddleware} from '../../rateLimititing'
import {
  AnalyticsGatewayKeyUnavailableError,
  InvalidAnalyticsStateError,
  OHTTP_REQUEST_CONTENT_TYPE,
  OHTTP_RESPONSE_CONTENT_TYPE,
  ReportNotificationInteractionRequest,
} from './contracts'

export const ReportNotificationInteractionEndpoint = HttpApiEndpoint.get(
  'reportNotificationInteraction',
  '/report/notification-interaction'
)
  .setHeaders(CommonHeaders)
  .setUrlParams(ReportNotificationInteractionRequest)
  .addSuccess(NoContentResponse)
  .annotate(MaxExpectedDailyCall, 5000)

/**
 * OHTTP gateway: the app only calls it through an analytics relay, so the
 * client IP never reaches Vexl. Rate limiting therefore counts per relay.
 */
const relayEndpoint = <Name extends string>(
  name: Name,
  path: `/${string}`
): HttpApiEndpoint.HttpApiEndpoint<
  Name,
  'POST',
  never,
  never,
  Uint8Array,
  never,
  Uint8Array,
  InvalidAnalyticsStateError | AnalyticsGatewayKeyUnavailableError
> =>
  HttpApiEndpoint.post(name, path)
    .setPayload(
      HttpApiSchema.Uint8Array({contentType: OHTTP_REQUEST_CONTENT_TYPE})
    )
    .addSuccess(
      HttpApiSchema.Uint8Array({contentType: OHTTP_RESPONSE_CONTENT_TYPE})
    )
    .addError(InvalidAnalyticsStateError, {status: 400})
    .addError(AnalyticsGatewayKeyUnavailableError, {status: 503})
    .annotate(MaxExpectedDailyCall, 1_000_000)

export const RelayAnalyticsStateEndpoint = relayEndpoint(
  'relayAnalyticsState',
  '/analytics/ohttp'
)
const DiagnosticEndpoint = relayEndpoint(
  'relayDiagnostic',
  '/diagnostics/ohttp'
)

const RootGroup = HttpApiGroup.make('root', {topLevel: true})
  .add(ReportNotificationInteractionEndpoint)
  .add(RelayAnalyticsStateEndpoint)
  .add(DiagnosticEndpoint)

export const MetricsApiSpecification = HttpApi.make('Metrics Service')
  .add(RootGroup.middlewareEndpoints(RateLimitingMiddleware))
  .addError(NotFoundError, {status: 404})
  .addError(UnexpectedServerError, {status: 500})
