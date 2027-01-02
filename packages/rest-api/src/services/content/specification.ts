import {HttpApi, HttpApiEndpoint, HttpApiGroup} from '@effect/platform/index'
import {
  NotFoundError,
  UnauthorizedError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {Schema} from 'effect'
import {BtcPayServerWebhookHeader} from '../../btcPayServerWebhookHeader'
import {CommonHeaders} from '../../commonHeaders'
import {MaxExpectedDailyCall} from '../../MaxExpectedDailyCountAnnotation'
import {NoContentResponse} from '../../NoContentResponse.brand'
import {RateLimitingMiddleware} from '../../rateLimititing'
import {
  BlogPostsResponse,
  BlogsArticlesResponse,
  CmsEventsResponse,
  CreateInvoiceError,
  CreateInvoiceRequest,
  CreateInvoiceResponse,
  DeviceConfigResponse,
  EventsResponse,
  GetInvoiceGeneralError,
  GetInvoicePaymentMethodsGeneralError,
  GetInvoiceRequest,
  GetInvoiceResponse,
  GetInvoiceStatusTypeRequest,
  GetInvoiceStatusTypeResponse,
  GetLegalDocumentsRequest,
  GetVexlProductNotificationsRequest,
  GetVexlProductNotificationsResponse,
  InvoiceNotFoundError,
  LegalDocumentsResponse,
  MapStylesResponse,
  NewsAndAnnouncementsResponse,
  UpdateInvoiceWebhookError,
} from './contracts'

export const GetEventsEndpoint = HttpApiEndpoint.get(
  'getEvents',
  '/content/events'
)
  .addSuccess(EventsResponse)
  .annotate(MaxExpectedDailyCall, 100)

export const GetBlogArticlesEndpoint = HttpApiEndpoint.get(
  'getBlogArticles',
  '/content/blogs'
)
  .addSuccess(BlogsArticlesResponse)
  .annotate(MaxExpectedDailyCall, 100)

export const GetPublishedBlogPostsEndpoint = HttpApiEndpoint.get(
  'getPublishedBlogPosts',
  '/content/website/blog-posts'
)
  .addSuccess(BlogPostsResponse)
  .annotate(MaxExpectedDailyCall, 1000)

export const GetPublishedEventsEndpoint = HttpApiEndpoint.get(
  'getPublishedEvents',
  '/content/website/events'
)
  .addSuccess(CmsEventsResponse)
  .annotate(MaxExpectedDailyCall, 1000)

export const GetLegalDocumentsEndpoint = HttpApiEndpoint.get(
  'getLegalDocuments',
  '/content/legal-documents'
)
  .setUrlParams(GetLegalDocumentsRequest)
  .addSuccess(LegalDocumentsResponse)
  .annotate(MaxExpectedDailyCall, 100)

const LegalDocumentsApiGroup = HttpApiGroup.make('LegalDocuments').add(
  GetLegalDocumentsEndpoint
)

const CmsContentApiGroup = HttpApiGroup.make('Cms')
  .add(GetEventsEndpoint)
  .add(GetBlogArticlesEndpoint)
  .add(GetPublishedBlogPostsEndpoint)
  .add(GetPublishedEventsEndpoint)

export const NewsAndAnonouncementsEndpoint = HttpApiEndpoint.get(
  'getNewsAndAnnouncements',
  '/content/news-and-announcements'
)
  .setHeaders(CommonHeaders)
  .addSuccess(NewsAndAnnouncementsResponse)
  .annotate(MaxExpectedDailyCall, 500)

const NewsAndAnnouncementsApiGroup = HttpApiGroup.make(
  'NewsAndAnnouncements'
).add(NewsAndAnonouncementsEndpoint)

export const GetMapStylesEndpoint = HttpApiEndpoint.get(
  'getMapStyles',
  '/content/map-styles'
)
  .addSuccess(MapStylesResponse)
  .annotate(MaxExpectedDailyCall, 500)

const MapApiGroup = HttpApiGroup.make('Map').add(GetMapStylesEndpoint)

export const GetDeviceConfigEndpoint = HttpApiEndpoint.get(
  'getDeviceConfig',
  '/content/device-config'
)
  .addSuccess(DeviceConfigResponse)
  .annotate(MaxExpectedDailyCall, 500)

const DeviceConfigApiGroup = HttpApiGroup.make('DeviceConfig').add(
  GetDeviceConfigEndpoint
)

export const GetVexlProductNotificationsEndpoint = HttpApiEndpoint.get(
  'getVexlProductNotifications',
  '/content/vexl-product-notifications'
)
  .setHeaders(CommonHeaders)
  .setUrlParams(GetVexlProductNotificationsRequest)
  .addSuccess(GetVexlProductNotificationsResponse)
  .annotate(MaxExpectedDailyCall, 10000)

const VexlProductNotificationsApiGroup = HttpApiGroup.make(
  'VexlProductNotifications'
).add(GetVexlProductNotificationsEndpoint)

export const CreateInvoiceEndpoint = HttpApiEndpoint.post(
  'createInvoice',
  '/content/createInvoice'
)
  .setPayload(CreateInvoiceRequest)
  .addSuccess(CreateInvoiceResponse)
  .addError(CreateInvoiceError, {status: 400})
  .addError(InvoiceNotFoundError, {status: 400})
  .addError(GetInvoicePaymentMethodsGeneralError, {status: 502})
  .annotate(MaxExpectedDailyCall, 10)

export const GetInvoiceEndpoint = HttpApiEndpoint.get(
  'getInvoice',
  '/content/getInvoice'
)
  .setUrlParams(GetInvoiceRequest)
  .addSuccess(GetInvoiceResponse)
  .addError(InvoiceNotFoundError, {status: 400})
  .addError(GetInvoiceGeneralError, {status: 502})
  .annotate(MaxExpectedDailyCall, 50)

export const GetInvoiceStatusTypeEndpoint = HttpApiEndpoint.get(
  'getInvoiceStatusType',
  '/content/getInvoiceStatusType'
)
  .setUrlParams(GetInvoiceStatusTypeRequest)
  .addSuccess(GetInvoiceStatusTypeResponse)
  .addError(InvoiceNotFoundError, {status: 400})
  .addError(GetInvoiceGeneralError, {status: 502})
  .annotate(MaxExpectedDailyCall, 50)

export const UpdateInvoiceStateWebhookEndpoint = HttpApiEndpoint.post(
  'updateInvoiceStateWebhook',
  '/content/invoice/btcpay-webhook'
)
  .setHeaders(BtcPayServerWebhookHeader)
  .setPayload(Schema.Unknown)
  .addSuccess(NoContentResponse)
  .addError(UnauthorizedError, {status: 401})
  .addError(UpdateInvoiceWebhookError, {status: 400})
  .annotate(MaxExpectedDailyCall, 1000)

const DonationsApiGroup = HttpApiGroup.make('Donations')
  .add(CreateInvoiceEndpoint)
  .add(GetInvoiceEndpoint)
  .add(UpdateInvoiceStateWebhookEndpoint)
  .add(GetInvoiceStatusTypeEndpoint)

export const ContentApiSpecification = HttpApi.make('Content API')
  .add(CmsContentApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(NewsAndAnnouncementsApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(MapApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(DeviceConfigApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(
    VexlProductNotificationsApiGroup.middlewareEndpoints(RateLimitingMiddleware)
  )
  .add(DonationsApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(LegalDocumentsApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .addError(NotFoundError, {status: 404})
  .addError(UnexpectedServerError, {status: 500})
