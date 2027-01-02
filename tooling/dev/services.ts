/**
 * Service registry + env builder.
 *
 * Describes every runnable HOST node process (the 10 backend services and the 3
 * web apps) and, for each, builds the COMPLETE non-secret env it should receive.
 * The supervisor (dev-backend.ts) layers the loaded `.env.local` secrets on top,
 * so anything here can be overridden.
 *
 * Each backend service gets its OWN database (DB_URL points at it). All backend
 * services receive the shared crypto keys, REDIS_URL, REDIS_NAMESPACE_PREFIX,
 * METRICS_QUEUE_NAME, OTLP_TRACE_EXPORTER_URL, SERVICE_NAME/VERSION and NODE_ENV
 * (via `commonServiceEnv`). Each service's `buildEnv` only adds its own extras.
 */
import {Array, Option, pipe, Record} from 'effect'
import devConfig, {type DevConfig} from '../../dev.config'
import {detectLanIp} from './lanIp'
import {type Secrets} from './secrets'

export type ServiceKind = 'service' | 'web'

export interface ServiceNeeds {
  readonly db?: string
  /** The standalone geocoding Postgres (geocoding-postgres container). */
  readonly geocodingDb?: boolean
  readonly redis: boolean
  readonly s3: boolean
}

export type RunSpec =
  | {readonly type: 'tsx'; readonly entry: string}
  | {readonly type: 'pnpm-script'; readonly script: string}

export interface EnvContext {
  readonly cfg: DevConfig
  /** Effective ports (after applying .env.local overrides). */
  readonly ports: Record<string, number>
  readonly healthPorts: Record<string, number>
}

export interface RunnableApp {
  readonly name: string
  readonly workspaceName: string
  readonly dir: string
  readonly kind: ServiceKind
  readonly portKey: string
  readonly extraPortKeys?: readonly string[]
  readonly healthPortKey?: string
  readonly needs: ServiceNeeds
  readonly run: RunSpec
  readonly secretKeys?: readonly string[]
  /**
   * Service-specific env extras. The shared backend block is added separately
   * for `kind: 'service'` apps; `kind: 'web'` apps return their full env here.
   */
  readonly buildEnv: (ctx: EnvContext) => Record<string, string>
}

// --- small helpers ---------------------------------------------------------

const stringifyValues = (
  obj: Record<string, string | number | boolean>
): Record<string, string> =>
  Object.fromEntries(
    pipe(
      Object.entries(obj),
      Array.map(([key, value]) => [key, String(value)])
    )
  )

const serviceNameOf = (name: string): string =>
  name.replace(/-/g, '_').toUpperCase()

const httpUrl = (ctx: EnvContext, portKey: string): string =>
  `http://${ctx.cfg.infra.host}:${ctx.ports[portKey]}`

/** Reachable from simulators, emulators and other devices on the network. */
const lanHost = (ctx: EnvContext): string =>
  Option.getOrElse(detectLanIp(), () => ctx.cfg.infra.host)

const lanMinioUrl = (ctx: EnvContext): string =>
  `http://${lanHost(ctx)}:${ctx.ports.minioApi}`

export const dbEnv = (
  ctx: EnvContext,
  dbName: string
): Record<string, string> => ({
  DB_URL: `postgresql://${ctx.cfg.infra.host}:${ctx.ports.postgres}/${dbName}`,
  DB_USER: ctx.cfg.infra.postgres.user,
  DB_PASSWORD: ctx.cfg.infra.postgres.password,
  // Split form for apps reading DB_HOST/DB_PORT/DB_NAME (backoffice/dashboard).
  DB_HOST: ctx.cfg.infra.host,
  DB_PORT: String(ctx.ports.postgres),
  DB_NAME: dbName,
})

export const geocodingDbEnv = (ctx: EnvContext): Record<string, string> => ({
  GEOCODING_DB_URL: `postgresql://${ctx.cfg.infra.host}:${ctx.ports.geocodingPostgres}/${ctx.cfg.geocodingDbName}`,
  GEOCODING_DB_USER: ctx.cfg.infra.postgres.user,
  GEOCODING_DB_PASSWORD: ctx.cfg.infra.postgres.password,
})

const s3Env = (
  ctx: EnvContext,
  bucket = ctx.cfg.infra.minio.bucket
): Record<string, string> => ({
  S3_ENDPOINT: httpUrl(ctx, 'minioApi'),
  S3_FORCE_PATH_STYLE: 'true',
  S3_BUCKET_NAME: bucket,
  AWS_REGION: ctx.cfg.infra.minio.region,
  AWS_ACCESS_KEY_ID: ctx.cfg.infra.minio.rootUser,
  AWS_SECRET_ACCESS_KEY: ctx.cfg.infra.minio.rootPassword,
})

/** Shared env block applied to every `kind: 'service'` app. */
const commonServiceEnv = (
  ctx: EnvContext,
  app: RunnableApp
): Record<string, string> => ({
  NODE_ENV: ctx.cfg.common.NODE_ENV,
  LOG_FORMAT: ctx.cfg.common.LOG_FORMAT,
  SERVICE_NAME: serviceNameOf(app.name),
  SERVICE_VERSION: ctx.cfg.common.SERVICE_VERSION,
  PORT: String(ctx.ports[app.portKey]),
  ...(app.healthPortKey !== undefined
    ? {HEALTH_PORT: String(ctx.healthPorts[app.healthPortKey])}
    : {}),
  REDIS_URL: `redis://${ctx.cfg.infra.host}:${ctx.ports.redis}`,
  REDIS_NAMESPACE_PREFIX: ctx.cfg.infra.redis.namespacePrefix,
  METRICS_QUEUE_NAME: ctx.cfg.infra.redis.metricsQueueName,
  DISABLE_METRICS: ctx.cfg.common.DISABLE_METRICS,
  OTLP_TRACE_EXPORTER_URL: ctx.cfg.common.OTLP_TRACE_EXPORTER_URL,
  GRAFANA_URL: httpUrl(ctx, 'grafana'),
  // Uid from tooling/dev/observability/grafana/provisioning/datasources/tempo.yaml
  GRAFANA_TEMPO_DATASOURCE_UID: 'vexl-local-traces',
  ...ctx.cfg.devCryptoKeys,
  SECRET_SERVER_HMAC_KEY: Buffer.alloc(32, 1).toString('base64'),
  ...(app.needs.db !== undefined ? dbEnv(ctx, app.needs.db) : {}),
  ...(app.needs.geocodingDb === true ? geocodingDbEnv(ctx) : {}),
})

const tsxService = (entry: string): RunSpec => ({type: 'tsx', entry})

// --- the registry ----------------------------------------------------------

const dbn = devConfig.dbNames
const sc = devConfig.serviceConstants

export const SERVICES: readonly RunnableApp[] = [
  {
    name: 'user-service',
    workspaceName: '@vexl-next/user-service',
    dir: 'apps/user-service',
    kind: 'service',
    portKey: 'userService',
    healthPortKey: 'userService',
    needs: {db: dbn.user, redis: true, s3: false},
    run: tsxService('src/index.ts'),
    secretKeys: [
      'PRELUDE_API_TOKEN',
      'TURNSTILE_SECRET_KEY',
      'TURNSTILE_EXPECTED_HOSTNAME',
    ],
    buildEnv: (ctx) => ({
      FEEDBACK_URL_TO_REDIRECT_TO: httpUrl(ctx, 'feedbackService'),
      // Notify the dashboard's updates server when a new user registers, so
      // its UI updates live.
      DASHBOARD_UPDATES_URL: httpUrl(ctx, 'dashboardUpdates'),
      ...ctx.cfg.dummyLogin,
      ...stringifyValues(sc.userService),
    }),
  },
  {
    name: 'contact-service',
    workspaceName: '@vexl-next/contact-service',
    dir: 'apps/contact-service',
    kind: 'service',
    portKey: 'contactService',
    extraPortKeys: ['contactServiceInternal'],
    healthPortKey: 'contactService',
    needs: {db: dbn.contact, redis: true, s3: true},
    run: tsxService('src/index.ts'),
    secretKeys: [
      'EXPO_ACCESS_TOKEN',
      'AWS_ACCESS_KEY_ID',
      'AWS_SECRET_ACCESS_KEY',
    ],
    buildEnv: (ctx) => ({
      // Optional feature; real token via .env.local enables Expo push.
      EXPO_ACCESS_TOKEN: '',
      // Notify the dashboard's updates server when contacts are imported, so
      // its connection metrics update live.
      DASHBOARD_UPDATES_URL: httpUrl(ctx, 'dashboardUpdates'),
      INTERNAL_SERVER_PORT: String(ctx.ports.contactServiceInternal),
      ...stringifyValues(sc.contactService),
      ...s3Env(ctx),
    }),
  },
  {
    name: 'offer-service',
    workspaceName: '@vexl-next/offer-service',
    dir: 'apps/offer-service',
    kind: 'service',
    portKey: 'offerService',
    healthPortKey: 'offerService',
    needs: {db: dbn.offer, redis: true, s3: false},
    run: tsxService('src/index.ts'),
    buildEnv: () => stringifyValues(sc.offerService),
  },
  {
    name: 'chat-service',
    workspaceName: '@vexl-next/chat-service',
    dir: 'apps/chat-service',
    kind: 'service',
    portKey: 'chatService',
    healthPortKey: 'chatService',
    needs: {db: dbn.chat, redis: true, s3: true},
    run: tsxService('src/index.ts'),
    buildEnv: (ctx) => ({
      ...stringifyValues(sc.chatService),
      ...s3Env(ctx, ctx.cfg.infra.minio.chatImagesBucket),
      // Only used to sign URLs the app calls directly, so devices must reach it.
      S3_ENDPOINT: lanMinioUrl(ctx),
    }),
  },
  {
    name: 'location-service',
    workspaceName: '@vexl-next/location-service',
    dir: 'apps/location-service',
    kind: 'service',
    portKey: 'locationService',
    healthPortKey: 'locationService',
    needs: {geocodingDb: true, redis: false, s3: false},
    run: tsxService('src/index.ts'),
    secretKeys: ['GOOGLE_PLACES_API_KEY'],
    buildEnv: () => ({
      // Optional feature; real key via .env.local enables autocomplete.
      GOOGLE_PLACES_API_KEY: '',
    }),
  },
  {
    name: 'notification-service',
    workspaceName: '@vexl-next/notification-service',
    dir: 'apps/notification-service',
    kind: 'service',
    portKey: 'notificationService',
    healthPortKey: 'notificationService',
    needs: {db: dbn.notification, redis: true, s3: false},
    run: tsxService('src/index.ts'),
    secretKeys: ['EXPO_ACCESS_TOKEN', 'NOTIFICATION_THROTTLE_TTL_MINUTES'],
    buildEnv: () => ({
      EXPO_ACCESS_TOKEN: '',
    }),
  },
  {
    name: 'btc-exchange-rate-service',
    workspaceName: '@vexl-next/btc-exchange-rate-service',
    dir: 'apps/btc-exchange-rate-service',
    kind: 'service',
    portKey: 'btcExchangeRateService',
    healthPortKey: 'btcExchangeRateService',
    needs: {redis: false, s3: false},
    run: tsxService('src/index.ts'),
    buildEnv: () => ({}),
  },
  {
    name: 'feedback-service',
    workspaceName: '@vexl-next/feedback-service',
    dir: 'apps/feedback-service',
    kind: 'service',
    portKey: 'feedbackService',
    healthPortKey: 'feedbackService',
    needs: {db: dbn.feedback, redis: false, s3: false},
    run: tsxService('src/index.ts'),
    buildEnv: () => ({}),
  },
  {
    name: 'content-service',
    workspaceName: '@vexl-next/content-service',
    dir: 'apps/content-service',
    kind: 'service',
    portKey: 'contentService',
    extraPortKeys: ['contentServiceInternal'],
    healthPortKey: 'contentService',
    needs: {db: dbn.content, redis: false, s3: false},
    run: tsxService('src/index.ts'),
    secretKeys: [
      'BTC_PAY_SERVER_URL',
      'BTC_PAY_SERVER_API_KEY',
      'BTC_PAY_SERVER_STORE_ID',
      'BTC_PAY_SERVER_WEBHOOK_SECRET',
    ],
    buildEnv: (ctx) => ({
      ...stringifyValues(sc.contentService),
      INTERNAL_SERVER_PORT: String(ctx.ports.contentServiceInternal),
      // Optional integrations — empty by default, set in .env.local to enable.
      BTC_PAY_SERVER_URL: '',
      BTC_PAY_SERVER_API_KEY: '',
      BTC_PAY_SERVER_STORE_ID: '',
      BTC_PAY_SERVER_WEBHOOK_SECRET: '',
    }),
  },
  {
    name: 'metrics-service',
    workspaceName: '@vexl-next/metrics-service',
    dir: 'apps/metrics-service',
    kind: 'service',
    portKey: 'metricsService',
    healthPortKey: 'metricsService',
    needs: {db: dbn.metrics, redis: true, s3: false},
    run: tsxService('src/index.ts'),
    buildEnv: (ctx) => ({
      ANALYTICS_OHTTP_GATEWAY_SECRETS: ctx.cfg.analyticsRelay.gatewaySecret,
    }),
  },
]

export const WEB_APPS: readonly RunnableApp[] = [
  {
    name: 'backoffice-app',
    workspaceName: '@vexl-next/backoffice-app',
    dir: 'apps/backoffice-app',
    kind: 'web',
    portKey: 'backofficeApp',
    needs: {db: dbn.backoffice, redis: false, s3: true},
    run: {type: 'pnpm-script', script: 'dev'},
    secretKeys: ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'],
    buildEnv: (ctx) => ({
      NODE_ENV: ctx.cfg.common.NODE_ENV,
      SERVICE_NAME: 'BACKOFFICE_APP',
      SERVICE_VERSION: ctx.cfg.common.SERVICE_VERSION,
      PORT: String(ctx.ports.backofficeApp),
      ...dbEnv(ctx, dbn.backoffice),
      ...stringifyValues(sc.backofficeApp),
      BACKOFFICE_ORIGIN: httpUrl(ctx, 'backofficeApp'),
      ...Record.mapKeys(dbEnv(ctx, dbn.metrics), (key) => `METRICS_${key}`),
      CONTACT_INTERNAL_SERVER_URL: httpUrl(ctx, 'contactServiceInternal'),
      CONTENT_INTERNAL_SERVER_URL: httpUrl(ctx, 'contentServiceInternal'),
      CONTENT_API_INTERNAL_URL: httpUrl(ctx, 'contentService'),
      ...s3Env(ctx),
      // Browsers upload to and load images from MinIO directly, and other
      // devices on the network can open the dev server.
      S3_ENDPOINT: lanMinioUrl(ctx),
      RESOURCES_BASE_URL: `${lanMinioUrl(ctx)}/${ctx.cfg.infra.minio.bucket}`,
      DEV_LAN_IP: lanHost(ctx),
    }),
  },
  {
    name: 'web-app',
    workspaceName: 'web-app',
    dir: 'apps/web-app',
    kind: 'web',
    portKey: 'webApp',
    needs: {redis: false, s3: false},
    run: {type: 'pnpm-script', script: 'dev'},
    buildEnv: (ctx) => ({
      NODE_ENV: ctx.cfg.common.NODE_ENV,
      PORT: String(ctx.ports.webApp),
      // NOTE: this site has no `local` backend preset — getEnvPreset() only
      // switches prod vs stage. With BE_ENV unset it talks to the STAGE backend.
    }),
  },
  {
    name: 'dashboard-app',
    workspaceName: '@vexl-next/dashboard-app',
    dir: 'apps/dashboard-app',
    kind: 'web',
    // The UI is served by the vite dev server (the `dev` script runs both the
    // node server and `vite dev`); display/validate that port.
    portKey: 'dashboardUi',
    extraPortKeys: [
      'dashboardClient',
      'dashboardUpdates',
      'dashboardSocket',
      'dashboardHealth',
    ],
    needs: {db: dbn.contact, redis: false, s3: false},
    // `dev` = `dev:server` (tsx server/index.ts) + `dev:client` (vite dev). The
    // server reads the contact db read-only; vite serves the UI and proxies
    // /websocket -> the socket server (SOCKET_SERVER_PORT).
    run: {type: 'pnpm-script', script: 'dev'},
    buildEnv: (ctx) => ({
      NODE_ENV: ctx.cfg.common.NODE_ENV,
      LOG_FORMAT: ctx.cfg.common.LOG_FORMAT,
      SERVICE_NAME: 'DASHBOARD_APP',
      SERVICE_VERSION: ctx.cfg.common.SERVICE_VERSION,
      PORT: String(ctx.ports.dashboardClient),
      UPDATES_SERVER_PORT: String(ctx.ports.dashboardUpdates),
      SOCKET_SERVER_PORT: String(ctx.ports.dashboardSocket),
      HEALTH_PORT: String(ctx.ports.dashboardHealth),
      ...dbEnv(ctx, dbn.contact),
      DB_DATABASE_NAME_CONTACT: dbn.contact,
    }),
  },
]

export const ALL_APPS: readonly RunnableApp[] = [...SERVICES, ...WEB_APPS]

const APP_BY_NAME: Record<string, RunnableApp> = Object.fromEntries(
  pipe(
    ALL_APPS,
    Array.map((app) => [app.name, app])
  )
)

const LEGACY_APP_NAMES: Record<string, string> = {
  'account-deletion-website': 'web-app',
}

export const findApp = (name: string): RunnableApp | undefined =>
  APP_BY_NAME[LEGACY_APP_NAMES[name] ?? name]

/** All databases the Postgres init script must create. */
export const allDatabaseNames = (): readonly string[] =>
  Object.values(devConfig.dbNames)

const pickSecrets = (
  keys: readonly string[] | undefined,
  secrets: Secrets
): Secrets => {
  const result: Secrets = {}
  if (keys === undefined) return result

  for (const key of keys) {
    const value = secrets[key]
    if (value !== undefined) result[key] = value
  }
  return result
}

/** Secrets injected into every backend service when present in `.env.local`. */
const commonServiceSecretKeys: readonly string[] = ['SENTRY_DSN']

/**
 * Build the final env for one app: shared backend block (services only) + the
 * app's own extras + declared `.env.local` secrets layered on top (secrets win).
 */
export const buildFinalEnv = (
  app: RunnableApp,
  ctx: EnvContext,
  secrets: Secrets
): Record<string, string> => {
  const base =
    app.kind === 'service'
      ? {
          ...commonServiceEnv(ctx, app),
          ...pickSecrets(commonServiceSecretKeys, secrets),
        }
      : {}
  return {
    ...base,
    ...app.buildEnv(ctx),
    ...pickSecrets(app.secretKeys, secrets),
  }
}
