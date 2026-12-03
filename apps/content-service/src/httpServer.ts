import {
  HttpApiBuilder,
  HttpApiSwagger,
  HttpMiddleware,
  HttpServer,
} from '@effect/platform/index'
import {ContentApiSpecification} from '@vexl-next/rest-api/src/services/content/specification'
import {redisUrl} from '@vexl-next/server-utils/src/commonConfigs'
import {VexlProductNotificationProducerLayer} from '@vexl-next/server-utils/src/ContentServiceVexlProductNotificationMq'
import {healthServerLayer} from '@vexl-next/server-utils/src/HealthServer'
import {NodeHttpServerLiveWithPortFromEnv} from '@vexl-next/server-utils/src/NodeHttpServerLiveWithPortFromEnv'
import {RateLimitingService} from '@vexl-next/server-utils/src/RateLimiting'
import {rateLimitingMiddlewareLayer} from '@vexl-next/server-utils/src/RateLimiting/rateLimitngMiddlewareLayer'
import {RedisConnectionService} from '@vexl-next/server-utils/src/RedisConnection'
import {RedisService} from '@vexl-next/server-utils/src/RedisService'
import {ServerCrypto} from '@vexl-next/server-utils/src/ServerCrypto'
import {Layer} from 'effect'
import {cryptoConfig, healthServerPortConfig} from './configs'
import {BlogPostsDbService} from './db/BlogPostsDbService'
import {EventsDbService} from './db/EventsDbService'
import DbLayer from './db/layer'
import {LegalDocumentsDbService} from './db/LegalDocumentsDbService'
import {VexlProductNotificationsDbService} from './db/VexlProductNotificationsDbService'
import {getBlogsHandler, getPublishedBlogPosts} from './handlers/blog'
import {createInvoiceHandler} from './handlers/donations/createInvoice'
import {getInvoiceHandler} from './handlers/donations/getInvoice'
import {getVexlProductNotificationsHandler} from './handlers/vexlProductNotifications/getVexlProductNotifications'

import {getInvoiceStatusTypeHandler} from './handlers/donations/getInvoiceStatusType'
import {updateInvoiceStateWebhook} from './handlers/donations/updateInvoiceStateWebhook'
import {UpdateInvoiceStateWebhookService} from './handlers/donations/UpdateInvoiceStateWebhookService'
import {getEventsHandler, getPublishedEvents} from './handlers/events'
import {getDeviceConfigHandler} from './handlers/getDeviceConfig'
import {getMapStylesHandler} from './handlers/getMapStyles'
import {newsAndAnonouncementsHandler} from './handlers/getNewsAndAnnonuncements'
import {getLegalDocuments} from './handlers/legalDocuments'
import {internalServerLive} from './internalServer'
import {CacheService} from './utils/cache'
import {BtcPayServerService} from './utils/donations'
import {MapStylesService} from './utils/mapStyles'

const CmsApiGroupLive = HttpApiBuilder.group(
  ContentApiSpecification,
  'Cms',
  (h) =>
    h
      .handle('getEvents', getEventsHandler)
      .handle('getBlogArticles', getBlogsHandler)
      .handle('getPublishedBlogPosts', () => getPublishedBlogPosts)
      .handle('getPublishedEvents', () => getPublishedEvents)
)

const NewsAndAnnouncementsApiGroupLive = HttpApiBuilder.group(
  ContentApiSpecification,
  'NewsAndAnnouncements',
  (h) => h.handle('getNewsAndAnnouncements', newsAndAnonouncementsHandler)
)

const MapApiGroupLive = HttpApiBuilder.group(
  ContentApiSpecification,
  'Map',
  (h) => h.handle('getMapStyles', getMapStylesHandler)
)

const DeviceConfigApiGroupLive = HttpApiBuilder.group(
  ContentApiSpecification,
  'DeviceConfig',
  (h) => h.handle('getDeviceConfig', getDeviceConfigHandler)
)

const VexlProductNotificationsApiGroupLive = HttpApiBuilder.group(
  ContentApiSpecification,
  'VexlProductNotifications',
  (h) =>
    h.handle('getVexlProductNotifications', getVexlProductNotificationsHandler)
)

const DonationsApiGroupLive = HttpApiBuilder.group(
  ContentApiSpecification,
  'Donations',
  (h) =>
    h
      .handle('createInvoice', createInvoiceHandler)
      .handle('getInvoice', getInvoiceHandler)
      .handleRaw('updateInvoiceStateWebhook', updateInvoiceStateWebhook)
      .handle('getInvoiceStatusType', getInvoiceStatusTypeHandler)
)

const LegalDocumentsApiGroupLive = HttpApiBuilder.group(
  ContentApiSpecification,
  'LegalDocuments',
  (h) =>
    h.handle('getLegalDocuments', ({urlParams}) =>
      getLegalDocuments(urlParams.locale)
    )
)

export const ContentApiLive = HttpApiBuilder.api(ContentApiSpecification).pipe(
  Layer.provide(CmsApiGroupLive),
  Layer.provide(NewsAndAnnouncementsApiGroupLive),
  Layer.provide(MapApiGroupLive),
  Layer.provide(DeviceConfigApiGroupLive),
  Layer.provide(VexlProductNotificationsApiGroupLive),
  Layer.provide(VexlProductNotificationsDbService.Live),
  Layer.provide(DonationsApiGroupLive),
  Layer.provide(LegalDocumentsApiGroupLive),
  Layer.provide(rateLimitingMiddlewareLayer(ContentApiSpecification))
)

export const ApiServerLive = HttpApiBuilder.serve(HttpMiddleware.logger).pipe(
  Layer.provide(HttpApiSwagger.layer()),
  Layer.provide(ContentApiLive),
  HttpServer.withLogAddress,
  Layer.provide(NodeHttpServerLiveWithPortFromEnv)
)

export const HttpServerLive = Layer.mergeAll(
  ApiServerLive,
  internalServerLive,
  healthServerLayer({port: healthServerPortConfig})
).pipe(
  Layer.provideMerge(ServerCrypto.layer(cryptoConfig)),
  Layer.provideMerge(RateLimitingService.Live),
  Layer.provideMerge(BlogPostsDbService.Live),
  Layer.provideMerge(EventsDbService.Live),
  Layer.provideMerge(LegalDocumentsDbService.Live),
  Layer.provideMerge(MapStylesService.Live),
  Layer.provideMerge(CacheService.Live),
  Layer.provideMerge(DbLayer),
  Layer.provideMerge(UpdateInvoiceStateWebhookService.Live),
  Layer.provideMerge(VexlProductNotificationProducerLayer),
  Layer.provideMerge(RedisService.Live),
  Layer.provideMerge(BtcPayServerService.Live),
  Layer.provideMerge(RedisConnectionService.layer(redisUrl))
)
