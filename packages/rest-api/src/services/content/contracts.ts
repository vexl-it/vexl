import {
  BlogId,
  BlogPost,
  BlogSlug,
  CmsEvent,
  EventId,
  Speaker,
} from '@vexl-next/domain/src/general/cms'
import {
  LegalDocuments,
  LegalDocumentsVersion,
} from '@vexl-next/domain/src/general/legalDocuments'
import {
  VexlProductNotification,
  VexlProductNotificationUuid,
} from '@vexl-next/domain/src/general/vexlProductNotification'
import {HttpsUrlString} from '@vexl-next/domain/src/utility/HttpsUrlString.brand'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {Uuid} from '@vexl-next/domain/src/utility/Uuid.brand'
import {Schema} from 'effect'

export const Event = Schema.Struct({
  id: EventId,
  startDate: Schema.Date,
  endDate: Schema.optionalWith(Schema.Date, {as: 'Option'}),
  link: Schema.String,
  name: Schema.String,
  venue: Schema.String,
  speakers: Schema.Array(Speaker),
  goldenGlasses: Schema.optionalWith(Schema.Boolean, {default: () => false}),
})
export type Event = typeof Event.Type

export const EventsResponse = Schema.Struct({
  events: Schema.Array(Event),
})
export type EventsResponse = typeof EventsResponse.Type

export const BlogArticlePreview = Schema.Struct({
  id: BlogId,
  title: Schema.String,
  slug: BlogSlug,
  teaserText: Schema.optionalWith(Schema.String, {as: 'Option'}),
  mainImage: Schema.optionalWith(UriString, {as: 'Option'}),
  link: Schema.String,
  publishedOn: Schema.DateFromString,
})
export type BlogArticlePreview = typeof BlogArticlePreview.Type

export const BlogsArticlesResponse = Schema.Struct({
  articles: Schema.Array(BlogArticlePreview),
})
export type BlogsArticlesResponse = typeof BlogsArticlesResponse.Type

export const BlogPostsResponse = Schema.Struct({
  blogPosts: Schema.Array(BlogPost),
})
export type BlogPostsResponse = typeof BlogPostsResponse.Type

export const CmsEventsResponse = Schema.Struct({
  events: Schema.Array(CmsEvent),
})
export type CmsEventsResponse = typeof CmsEventsResponse.Type

export class BlogSlugTakenError extends Schema.TaggedError<BlogSlugTakenError>(
  'BlogSlugTakenError'
)('BlogSlugTakenError', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
}) {}

export class DuplicateVexlProductNotificationUuidError extends Schema.TaggedError<DuplicateVexlProductNotificationUuidError>(
  'DuplicateVexlProductNotificationUuidError'
)('DuplicateVexlProductNotificationUuidError', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
}) {}

export const CreateVexlProductNotificationRequest = Schema.Struct({
  vexlProductNotification: VexlProductNotification,
  issuePushNotification: Schema.Boolean,
})
export type CreateVexlProductNotificationRequest =
  typeof CreateVexlProductNotificationRequest.Type

export const VexlProductNotificationResponse = Schema.Struct({
  vexlProductNotification: VexlProductNotification,
})
export type VexlProductNotificationResponse =
  typeof VexlProductNotificationResponse.Type

export const GetVexlProductNotificationsRequest = Schema.Struct({
  newerThan: Schema.DateFromString,
  lastVexlProductNotificationUuidFetched: Schema.optional(
    VexlProductNotificationUuid
  ),
})
export type GetVexlProductNotificationsRequest =
  typeof GetVexlProductNotificationsRequest.Type

export const GetVexlProductNotificationsResponse = Schema.Struct({
  vexlProductNotifications: Schema.Array(VexlProductNotification),
})
export type GetVexlProductNotificationsResponse =
  typeof GetVexlProductNotificationsResponse.Type

export const VexlBotNews = Schema.Struct({
  id: Uuid,
  content: Schema.String,
  type: Schema.Literal('info', 'warning'),
  action: Schema.Struct({
    text: Schema.String,
    url: HttpsUrlString,
  }).pipe(Schema.optionalWith({as: 'Option'})),
  cancelForever: Schema.Boolean,
  bubbleOrigin: Schema.optionalWith(
    Schema.Struct({
      title: Schema.String,
      subtitle: Schema.String,
    }),
    {as: 'Option'}
  ),
  cancelable: Schema.Boolean,
})
export type VexlBotNews = typeof VexlBotNews.Type

export const FullScreenWarning = Schema.Struct({
  id: Uuid,
  type: Schema.Literal('RED', 'YELLOW', 'GREEN'),
  title: Schema.String,
  description: Schema.String,
  cancelForever: Schema.Boolean,
  action: Schema.Struct({
    text: Schema.String,
    url: HttpsUrlString,
  }).pipe(Schema.optionalWith({as: 'Option'})),
  cancelable: Schema.Boolean,
})
export type FullScreenWarning = typeof FullScreenWarning.Type

export const LegalDocumentsUpdateNoticeButton = Schema.Struct({
  text: Schema.String,
  /** Without a link the button only closes the banner. */
  link: Schema.optionalWith(HttpsUrlString, {as: 'Option'}),
})
export type LegalDocumentsUpdateNoticeButton =
  typeof LegalDocumentsUpdateNoticeButton.Type

/**
 * The banner of a legal documents version users should be told about. Texts
 * are in the language from the request headers, falling back to English.
 */
export const LegalDocumentsUpdateNotice = Schema.Struct({
  publishedAt: UnixMilliseconds,
  title: Schema.String,
  /** May contain Markdown links. */
  description: Schema.String,
  leftButton: Schema.optionalWith(LegalDocumentsUpdateNoticeButton, {
    as: 'Option',
  }),
  rightButton: Schema.optionalWith(LegalDocumentsUpdateNoticeButton, {
    as: 'Option',
  }),
})
export type LegalDocumentsUpdateNotice = typeof LegalDocumentsUpdateNotice.Type

export const NewsAndAnnouncementsResponse = Schema.Struct({
  vexlBotNews: Schema.Array(VexlBotNews),
  fullScreenWarning: Schema.optionalWith(FullScreenWarning, {as: 'Option'}),
  /**
   * The most recent notifying versions, newest first. None when the server
   * skipped the lookup, e.g. for maintenance or a forced update.
   */
  legalDocumentsUpdates: Schema.optionalWith(
    Schema.Array(LegalDocumentsUpdateNotice),
    {as: 'Option'}
  ),
})
export type NewsAndAnnouncementsResponse =
  typeof NewsAndAnnouncementsResponse.Type

export const MapStyleJson = Schema.String.pipe(Schema.brand('MapStyleJson'))
export type MapStyleJson = typeof MapStyleJson.Type

export const MapStylesResponse = Schema.Struct({
  light: MapStyleJson,
  dark: MapStyleJson,
})
export type MapStylesResponse = typeof MapStylesResponse.Type

export const DeviceConfigResponse = Schema.Struct({
  trustedFriends: Schema.Boolean,
})
export type DeviceConfigResponse = typeof DeviceConfigResponse.Type

export class CreateInvoiceError extends Schema.TaggedError<CreateInvoiceError>(
  'CreateInvoiceError'
)('CreateInvoiceError', {
  cause: Schema.Unknown,
  message: Schema.String,
  status: Schema.optionalWith(Schema.Literal(400), {
    default: () => 400,
  }),
}) {}

export class InvoiceNotFoundError extends Schema.TaggedError<InvoiceNotFoundError>(
  'InvoiceNotFoundError'
)('InvoiceNotFoundError', {
  cause: Schema.Unknown,
  message: Schema.String,
  status: Schema.Literal(400),
}) {}

export class GetInvoiceGeneralError extends Schema.TaggedError<GetInvoiceGeneralError>(
  'GetInvoiceGeneralError'
)('GetInvoiceGeneralError', {
  cause: Schema.Unknown,
  message: Schema.String,
  status: Schema.Literal(502),
}) {}

export class UpdateInvoiceWebhookError extends Schema.TaggedError<UpdateInvoiceWebhookError>(
  'UpdateInvoiceWebhookError'
)('UpdateInvoiceWebhookError', {
  cause: Schema.Unknown,
  message: Schema.String,
  status: Schema.Literal(400),
}) {}

export class GetInvoicePaymentMethodsGeneralError extends Schema.TaggedError<GetInvoicePaymentMethodsGeneralError>(
  'GetInvoicePaymentMethodsGeneralError'
)('GetInvoicePaymentMethodsGeneralError', {
  cause: Schema.Unknown,
  message: Schema.String,
  status: Schema.Literal(502),
}) {}

export const InvoicePaymentMethod = Schema.Literal(
  'BTC-CHAIN',
  'BTC-LN',
  'BTC-LNURL'
)
export type InvoicePaymentMethod = typeof InvoicePaymentMethod.Type
export const CreateInvoiceRequest = Schema.Struct({
  amount: Schema.Number,
  currency: Schema.Literal('EUR'),
  paymentMethod: InvoicePaymentMethod,
})
export type CreateInvoiceRequest = typeof CreateInvoiceRequest.Type

export const InvoiceId = Schema.String.pipe(Schema.brand('InvoiceId'))
export type InvoiceId = typeof InvoiceId.Type

export const StoreId = Schema.String.pipe(Schema.brand('StoreId'))
export type StoreId = typeof StoreId.Type

export const PaymentLink = Schema.String.pipe(Schema.brand('PaymentLink'))
export type PaymentLink = typeof PaymentLink.Type

export const InvoiceStatus = Schema.Literal(
  'New',
  'Expired',
  'Paid',
  'Complete',
  'Confirmed',
  'Processing',
  'Invalid',
  'Settled'
)
export type InvoiceStatus = typeof InvoiceStatus.Type

export const CreateInvoiceResponse = Schema.Struct({
  invoiceId: InvoiceId,
  storeId: StoreId,
  fiatAmount: Schema.String,
  btcAmount: Schema.String,
  currency: Schema.Literal('EUR'),
  exchangeRate: Schema.String,
  paymentLink: PaymentLink,
  status: InvoiceStatus,
  paymentMethod: InvoicePaymentMethod,
  createdTime: UnixMilliseconds,
  expirationTime: UnixMilliseconds,
})
export type CreateInvoiceResponse = typeof CreateInvoiceResponse.Type

export const GetInvoiceRequest = Schema.Struct({
  invoiceId: InvoiceId,
  storeId: StoreId,
})
export type GetInvoiceRequest = typeof GetInvoiceRequest.Type

export const GetInvoiceResponse = Schema.Struct({
  invoiceId: InvoiceId,
  storeId: StoreId,
  status: InvoiceStatus,
})
export type GetInvoiceResponse = typeof GetInvoiceResponse.Type

export const InvoiceStatusType = Schema.Literal(
  'InvoiceCreated',
  'InvoiceReceivedPayment',
  'InvoicePaymentSettled',
  'InvoiceProcessing',
  'InvoiceExpired',
  'InvoiceSettled',
  'InvoiceInvalid'
)
export type InvoiceStatusType = typeof InvoiceStatusType.Type

// states of success invoice
// InvoiceCreated -> InvoicePaymentSettled -> InvoiceReceivedPayment ->
// -> InvoiceProcessing -> InvoiceSettled
export const statusTypeToStatusMap: Record<InvoiceStatusType, InvoiceStatus> = {
  InvoiceCreated: 'New',
  InvoicePaymentSettled: 'Processing',
  InvoiceReceivedPayment: 'Processing',
  InvoiceProcessing: 'Processing',
  InvoiceSettled: 'Settled',
  InvoiceExpired: 'Expired',
  InvoiceInvalid: 'Invalid',
}

export const statusToStatusTypeMap: Record<InvoiceStatus, InvoiceStatusType> = {
  New: 'InvoiceCreated',
  Paid: 'InvoiceReceivedPayment',
  Processing: 'InvoiceProcessing',
  Complete: 'InvoiceReceivedPayment',
  Confirmed: 'InvoicePaymentSettled',
  Settled: 'InvoiceSettled',
  Expired: 'InvoiceExpired',
  Invalid: 'InvoiceInvalid',
}

export const UpdateInvoiceStatusWebhookRequest = Schema.Struct({
  deliveryId: Schema.optionalWith(Schema.String, {
    as: 'Option',
  }),
  webhookId: Schema.optionalWith(Schema.String, {
    as: 'Option',
  }),
  originalDeliveryId: Schema.optionalWith(Schema.String, {
    as: 'Option',
  }),
  isRedelivery: Schema.optionalWith(Schema.Boolean, {
    default: () => true,
  }),
  type: InvoiceStatusType,
  timestamp: UnixMilliseconds,
  partiallyPaid: Schema.optionalWith(Schema.Boolean, {
    default: () => false,
  }),
  storeId: StoreId,
  invoiceId: InvoiceId,
  metadata: Schema.Struct({
    orderId: Schema.optionalWith(Schema.String, {
      as: 'Option',
    }),
    itemDesc: Schema.optionalWith(Schema.String, {
      as: 'Option',
    }),
    orderUrl: Schema.optionalWith(Schema.String, {
      as: 'Option',
    }),
  }),
})
export type UpdateInvoiceStatusWebhookRequest =
  typeof UpdateInvoiceStatusWebhookRequest.Type

export const GetInvoiceStatusTypeRequest = Schema.Struct({
  invoiceId: InvoiceId,
  storeId: StoreId,
})
export type GetInvoiceStatusTypeRequest =
  typeof GetInvoiceStatusTypeRequest.Type

export const GetInvoiceStatusTypeResponse = Schema.Struct({
  invoiceId: InvoiceId,
  statusType: InvoiceStatusType,
})
export type GetInvoiceStatusTypeResponse =
  typeof GetInvoiceStatusTypeResponse.Type

export const GetLegalDocumentsRequest = Schema.Struct({
  locale: Schema.String,
})
export type GetLegalDocumentsRequest = typeof GetLegalDocumentsRequest.Type

export const LegalDocumentsResponse = Schema.Struct({
  publishedAt: UnixMilliseconds,
  /** Each document in the requested locale, or English when it is missing. */
  documents: LegalDocuments,
})
export type LegalDocumentsResponse = typeof LegalDocumentsResponse.Type

export const LegalDocumentsVersionsResponse = Schema.Struct({
  /** Newest first. */
  versions: Schema.Array(LegalDocumentsVersion),
})
export type LegalDocumentsVersionsResponse =
  typeof LegalDocumentsVersionsResponse.Type
