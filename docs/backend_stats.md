# Backend metrics

Backend services report product metrics as `MetricsMessage`s pushed to a BullMQ queue. The metrics service consumes the queue and inserts each message into the `metrics` table (`name`, `uuid`, `value`, `timestamp`, `type`, `attributes` jsonb). The only exception is the notification interaction endpoint, which the metrics service writes to the table directly.

- `type` is `Increment` (event counter, `value` defaults to 1) or `Total` (gauge — absolute value at report time).
- Gauges are reported periodically. They run as a Redis-locked scheduled task (only one replica runs each tick) on each service's `REPORT_GAUGES_CRON` cron pattern (default `0 * * * *`, hourly at minute 0 UTC).

**Keep this document in sync**: when a metric or its attributes change, or a new one is added, update this file.

## IP rate limits

### Backend setup and privacy

Generate `SECRET_SERVER_HMAC_KEY` once per environment (`openssl rand -base64 32`) and store it in the server secret manager. Set the same value on all backend replicas before rollout, including the metrics service. This is a separate secret from the mobile-compatible phone key. Never send it to a client. The live limiter requires a base64-encoded 32-byte key at startup. The local development launcher supplies a test value.

`makeServerHmac` derives a separate key for each service and purpose using HKDF-SHA256. Give each new use a distinct, stable purpose. The limiter uses HMAC-SHA256 over the matched method and path plus the connecting IP. Redis counter keys contain a service prefix and an opaque identifier. Deploying this change or rotating the secret starts fresh counters. During a rolling deployment, old and new replicas count independently. Old plaintext counters expire 24 hours after their last write.

The existing Redis allowlist stays editable in plaintext. Each replica reads the small set on demand and caches only keyed digests for one second. Direct edits can take up to a second to take effect. Ordinary visitor addresses are never sent to Redis for membership checks.

### Monitoring

The shared limiter exports these Prometheus metrics directly. Counters start at zero when the service enables rate limiting. Labels are `rate_limit_service` (service name), `operation` (API endpoint name), `method`, `route` (matched template) and `limit` (effective requests per IP over 24 hours). No client identifiers are included.

| Counter | When it increments |
| --- | --- |
| `rate_limit_request_allowed_total` | The limiter allows a request. |
| `rate_limit_request_near_limit_total` | The limiter allows a request at 80–100% of its rolling limit. These requests also count as allowed. |
| `rate_limit_request_limited_total` | The limiter blocks a request. |

The `rate_limit_peak_usage` gauge reports the highest rolling 24-hour count observed for a single IP on each endpoint during the last completed minute, capped at the configured limit. Each replica keeps just one number per endpoint and publishes zero after an idle minute. Backoffice takes the maximum across replicas and the selected period. A block confirms full usage even before the next gauge update. Without an observation the table shows no peak. This measures peak usage at request time, so it cannot tell you the remaining allowance of a particular IP.

In Backoffice, grant the **Rate limits** section to the relevant passkeys. Configure `PROMETHEUS_URL` (read-only base URL) and `PROMETHEUS_NAMESPACE` (the deployment's Kubernetes namespace) on the admin server.

Configure Prometheus to scrape the backend services every 30 seconds and set `PROMETHEUS_SCRAPE_INTERVAL_SECONDS` on Backoffice to match (default 30, supported range 1–59 whole seconds). Each peak lasts one minute. Slower scrapes can miss it entirely. Changing the Backoffice setting alone does not change how often Prometheus collects metrics.

The rate calculation includes one extra scrape so consecutive buckets share a boundary sample. The dashboard multiplies the rate by the bucket duration and aggregates across replicas. Counts are estimates subject to scrape gaps and timing differences.

The dashboard refreshes once per minute. The chart separates near-limit requests from other allowed requests. It excludes allowlisted traffic, unmatched routes and requests that fail before a decision. A change to a threshold creates a separate series.

## Common attributes

Frontend-triggered metrics include attributes extracted from the request's common headers (`commonMetricAttributesFromHeaders` in `packages/server-utils`):

| Attribute | Value | Fallback |
| --- | --- | --- |
| `appVersion` | client semver, e.g. `1.2.3` | `unknown` |
| `appVersionCode` | client version code number | `unknown` |
| `appPlatform` | `ANDROID` / `IOS` / `CLI` / `WEB` | `unknown` |
| `appSource` | store the app was installed from | `unknown` |
| `clientCountryPrefix` | phone country prefix of the user | `none` |

These are referred to as *common* in the tables below.

## user-service

| Metric | Type | Attributes | Reported when |
| --- | --- | --- | --- |
| `NUMBER_OF_USERS_BY_COUNTRY` | Total | `countryPrefix` (`none` if unknown) | Gauge, hourly (`REPORT_GAUGES_CRON`); count of rows in `users` per country. |
| `NUMBER_OF_USERS` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); total count of users across all countries. |

### Phone verification cooldowns

Login, adding a phone and account deletion share one Redis claim per normalized number before calling Prelude. The key uses a purpose-specific server HMAC. The value is a random owner token. The 60 seconds start when Redis grants the claim. Concurrent requests and local denials never extend it. A `suspicious` or `in_block_list` block leaves it to expire. Other results release only the caller's claim. Code checks and dummy flows skip the guard.

Before claiming a number, the service checks the exact visitor IP from the trusted `CF-Connecting-IP` header. Two Prelude `blocked` responses with reason `suspicious` within five minutes start a one-minute IP cooldown across all numbers and both verification endpoints. After it expires, the next suspicious response starts a five-minute cooldown, followed by 15, 30 and then 60 minutes at most. The level resets two hours after the last counted response.

Requests already in flight can finish. Suspicious responses during an active IP cooldown do not advance or extend it. Local denials, block-list decisions, successful sends and transport failures leave the IP state unchanged. People sharing a public IP share its cooldown. Entering an issued code remains possible.

Redis stores the level and active block under a separate IP HMAC purpose. The first strike expires after five minutes. IP and phone identifiers never share a key, value or command. A failed strike update preserves the provider response and the phone cooldown.

Each user-service replica uses one additional Redis connection with a two-second command timeout and no offline queue or replay. An uncertain claim prevents a send. A cleanup failure preserves the provider result and the claim expires automatically. Only verification creation disables SDK retries and uses a 15-second deadline.

user-service exposes `verification_create_total` in Prometheus. Its only application label is `outcome`. Each completed request that reaches the guard reports one outcome. Header validation and dummy flows produce no samples. Counts include attempts with uncertain delivery and cannot be used to calculate an invoice.

| `outcome` | Meaning |
| --- | --- |
| `success`, `retry` | Status returned by Prelude. |
| `suspicious`, `in_block_list`, `repeated_attempts`, `invalid_phone_line`, `invalid_phone_number` | Known Prelude block reason. |
| `blocked_other`, `error` | Missing or unknown block reason, or an unexpected response or transport failure, respectively. |
| `cooldown` | An in-flight request or retained claim prevented a provider call. |
| `ip_cooldown` | The visitor IP was cooling down. No phone claim or provider call. |
| `guard_error` | No timely Redis admission decision. No provider call. |

#### Activate verification alerts

In the infrastructure repository, add these rules to the production Prometheus alerting groups after replacing `<namespace>`. Confirm the actual scrape interval before enabling. Use 15-second scrapes for the one-minute rule and evaluate every 15 seconds. With 30-second scrapes use a two-minute window for the first rule and keep the threshold at 20 for an earlier warning on sustained lower traffic. Prometheus extrapolates increases between scrapes. Validate the suggested volume threshold against normal peaks.

```yaml
groups:
  - name: PreludeVerification
    interval: 15s
    rules:
      - alert: PreludeSuspiciousSpike
        expr: sum by (namespace) (increase(verification_create_total{namespace="<namespace>",outcome="suspicious"}[1m])) >= 20
        labels: {severity: page}
        annotations:
          summary: "Prelude flagged a burst of suspicious verifications"
      - alert: PreludeCreateSpike
        expr: sum by (namespace) (increase(verification_create_total{namespace="<namespace>",outcome!~"cooldown|ip_cooldown|guard_error"}[5m])) >= 100
        labels: {severity: page}
        annotations:
          summary: "High verification request volume reaching Prelude"
```

Group notifications by `alertname` and `namespace` across replicas, with no pending period and a four-hour repeat interval. Verify one notification and recovery in staging using synthetic outcomes and a mocked provider. Confirm the counters are scraped before generating the burst. Compare provider outcomes with `cooldown`, `ip_cooldown` and the daily IP decisions in Backoffice. Investigate `guard_error` alongside Redis health. Never include request data in notifications.

## contact-service

| Metric | Type | Attributes | Reported when |
| --- | --- | --- | --- |
| `USER_LOGGED_IN` | Increment | common + `countryPrefix`, `numberExists` | User registers with the contact service right after login. `numberExists` is true when a user with the same phone number already existed (login from a new device / re-login without account deletion). |
| `USER_REFRESH` | Increment | common + `analyticsConsent` (bool, `false` for clients that don't send it) | User refresh endpoint is called (app foregrounded / periodic refresh, and right after the user changes analytics consent). |
| `USER_REACTIVATED` | Increment | common + `daysInactive` (int), `remindersReceived` (int), `daysSinceLastReminder` (int or `none`) | A returning user refreshes, or restores from a backup, after being inactive longer than `CONTACT_CONSIDERED_AS_EXPIRED_FOR_METRICS_AFTER_DAYS` (default 30), or after having received at least one inactivity reminder (so reminder-driven returns below the window are counted too). |
| `COUNT_OF_UNIQUE_USERS` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); users that have imported at least one contact. |
| `COUNT_OF_UNIQUE_CONTACTS` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); distinct imported contacts. |
| `COUNT_OF_INACTIVE_USERS` | Total | — | Reported by the user-inactivity notification job; users whose `refreshed_at` is older than the inactivity threshold (or null). |
| `COUNT_OF_INACTIVE_USERS_BY_REMINDERS_SENT` | Total | `remindersSent` (int) | Reported alongside `COUNT_OF_INACTIVE_USERS`; inactive users grouped by how many inactivity reminders they have received so far. Rows from one report share a timestamp. |
| `INACTIVITY_NOTIFICATION_SENT` | Increment (value = user count) | `variant` (`FIRST`/`OFFERS_DEACTIVATED`), `notificationOrdinal` (int — which reminder in a row this was) | The user-inactivity notification job enqueued reminders; one message per (variant, ordinal) group. |
| `COUNT_OF_ACTIVE_USERS` | Total | — | Daily scheduled task (`REPORT_ACTIVE_USERS_CRON`, default 00:30 UTC); users refreshed within the active window (`ACTIVE_USER_WINDOW_DAYS`, default 30 days). |
| `COUNT_OF_ACTIVE_USERS_BY_COUNTRY` | Total | `countryPrefix` (`none` if unknown) | Reported alongside `COUNT_OF_ACTIVE_USERS`; active users grouped by their phone country prefix. Rows from one report share a timestamp, and countries with no active users are omitted. |
| `COUNT_OF_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY` | Total | `countryPrefix` (`none` if unknown) | Reported alongside `COUNT_OF_ACTIVE_USERS`, with the same timestamp; users whose last refresh had `analyticsConsent` true (`users.analytics_consent`), active or not, grouped by phone country prefix. Every country with users is reported, zero included. |
| `COUNT_OF_ACTIVE_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY` | Total | `countryPrefix` (`none` if unknown) | Reported alongside `COUNT_OF_ACTIVE_USERS`, with the same timestamp; the active users of `COUNT_OF_ACTIVE_USERS_BY_COUNTRY` that also have analytics consent. Every country with users is reported, zero included. |
| `COUNT_OF_CONNECTIONS` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); total user⇄contact connections. |
| `USER_JOINED_CLUB_AND_IMPORTED_CONTACTS` | Increment | common + `clubUUid`, `contactsImported` | User joins a club (attribute says whether they imported contacts). |
| `CLUB_REPORTED` | Increment | common | Club member reports a club. |
| `CLUB_DEACTIVATED` | Increment | common | A report pushes a club over its report limit and it gets deactivated. |
| `NEW_APP_USER_NOTIFICATIONS_SENT` | Increment | `trackingId`, `metricVersion` | Currently unused — reporter exists but has no callers. |

## offer-service

| Metric | Type | Attributes | Reported when |
| --- | --- | --- | --- |
| `OFFER_CREATED` | Increment | common + `countryPrefix` (the offer's country), `offerType` (`BUY`/`SELL`) | New offer is created. |
| `OFFER_MODIFIED` | Increment | common | Offer is updated. |
| `OFFER_REPORTED` | Increment | common + `offerId` | Offer is reported — both the contact-network and the club report endpoints report under this name. |
| `OFFER_PUBLIC_PART_DELETED` | Increment | common | Offer is deleted. |
| `TOTAL_BUY_OFFERS`, `TOTAL_SELL_OFFERS` | Total | `countryPrefix` (`none` if unknown) | Gauge, hourly (`REPORT_GAUGES_CRON`); active offers (refreshed within last 30 days) per country. |
| `TOTAL_BUY_OFFERS_ACROSS_ALL`, `TOTAL_SELL_OFFERS_ACROSS_ALL`, `TOTAL_OFFERS_ACROSS_ALL` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); sums of the above across countries. |
| `TOTAL_BUY_OFFERS_EXPIRED`, `TOTAL_SELL_OFFERS_EXPIRED` | Total | `countryPrefix` (`none` if unknown) | Gauge, hourly (`REPORT_GAUGES_CRON`); offers not refreshed within the expiration period, per country. |
| `TOTAL_BUY_OFFERS_EXPIRED_ACROSS_ALL`, `TOTAL_SELL_OFFERS_EXPIRED_ACROSS_ALL`, `TOTAL_OFFERS_EXPIRED_ACROSS_ALL` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); sums of the above across countries. |
| `TOTAL_OFFERS_FLAGGED_ACROSS_ALL` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); non-expired offers with reports at or above the report threshold. |
| `MEAN_OFFER_VISIBILITY_PER_COUNTRY`, `MEDIAN_OFFER_VISIBILITY_PER_COUNTRY` | Increment (value = mean/median) | `countryPrefix` | Gauge-like, hourly (`REPORT_GAUGES_CRON`); mean/median number of users an active offer is visible to (private parts per offer). |

## chat-service

| Metric | Type | Attributes | Reported when |
| --- | --- | --- | --- |
| `MESSAGE_SENT` | Increment | common | A message is stored into an inbox — direct message, batch send, messaging request/cancel/approve/disapprove, or leave-chat message. |
| `REQUEST_SENT` | Increment | common | Messaging request is sent — from the `sendMessage`/`sendMessages` endpoints when the client-declared `messageType` is `REQUEST_MESSAGING`, and from the legacy V1/V2 handshake compat endpoints. |
| `REQUEST_CANCELED` | Increment | common | Messaging request is canceled — from `sendMessage`/`sendMessages` (`messageType` `CANCEL_REQUEST_MESSAGING`) and the legacy V1/V2 handshake compat endpoints. |
| `REQUEST_APPROVED` | Increment | common | Messaging request is approved — from `sendMessage`/`sendMessages` (`messageType` `APPROVE_MESSAGING`) and the legacy V1/V2 handshake compat endpoints. |
| `REQUEST_REJECTED` | Increment | common | Messaging request is disapproved — from `sendMessage`/`sendMessages` (`messageType` `DISAPPROVE_MESSAGING`) and the legacy V1/V2 handshake compat endpoints. |
| `CHAT_CLOSED` | Increment | common | User leaves a chat. |
| `MESSAGE_FETCHED_AND_REMOVED` | Increment (value = count) | common + `messageAgeSeconds` | Client confirms pulled messages, which deletes them from the inbox. `messageAgeSeconds` is the average age of the removed messages (seconds since the server accepted them); `unknown` when no messages were pulled (average of an empty set). |
| `MESSAGE_EXPIRED` | Increment (value = count) | — | Expired-messages cleanup task deletes old undelivered messages. |
| `TOTAL_INBOXES` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); total inboxes. |
| `TOTAL_INBOXES_WITH_UNREAD_MESSAGES` | Total | — | Gauge, hourly (`REPORT_GAUGES_CRON`); inboxes that have undelivered messages waiting. |

`REQUEST_SENT`/`REQUEST_CANCELED`/`REQUEST_APPROVED`/`REQUEST_REJECTED` reported from `sendMessage`/`sendMessages` rely on the `messageType` the client declares in the request — the server cannot inspect encrypted message content, so these counts are best-effort and can be spoofed by a malicious client.

## notification-service

| Metric | Type | Attributes | Reported when |
| --- | --- | --- | --- |
| `NOTIFICATION_SENT` | Increment | `trackingId`, `clientVersion`, `clientPlatform`, `systemNotificationSent`, `sentAt`, `channel` (`foreground_socket`/`background_socket`/`push`), `sendTaskType` | A notification is issued to a device through a socket or push. Includes notifications replayed on socket connect (throttle waiting list and the offline buffer for background-socket users). |
| `NOTIFICATION_PROCESSED` | Increment | common + `trackingId`, `processedAt` | Client reports it processed a received notification. |

`sendTaskType` is the `_tag` of the send task that produced the notification: `NewChatMessageNoticeSendTask`, `NewUserNoticeSendTask`, `NewClubUserNoticeSendTask`, `UserAdmittedToClubNoticeSendTask`, `UserInactivityNoticeSendTask`, `UserLoginOnDifferentDeviceNoticeSendTask`, `ClubFlaggedNoticeSendTask`, `ClubExpiredNoticeSendTask`, `NewContentNoticeSendTask` or `VexlProductNotificationSendTask`. Stream-only chat messages (`StreamOnlyChatMessageSendTask`) are never reported.

## feedback-service

| Metric | Type | Attributes | Reported when |
| --- | --- | --- | --- |
| `TRADE_FEEDBACK_SUBMITTED` | Increment | common + `positive` (boolean, stars >= 4) | A `trade` feedback form gets its stars for the first time (once per `formId`; later star changes are not reported). It is a chat rating, not a completed trade. Stars, objections, text and `formId` are not part of the metric. |

## metrics-service

| Metric | Type | Attributes | Reported when |
| --- | --- | --- | --- |
| `NOTIFICATION_INTERACTION_<notificationType>_<type>` | Increment (value = reported count) | common + `clientVersion`, `clientPlatform`, and optional `notificationsEnabled`, `backgroundTaskEnabled`, `trackingId`, `isVisible`, `systemNotificationSent` | Client reports a notification interaction. `notificationType` is `Chat` or `Network`; `type` is `ChatMessageReceived`, `BackgroundMessageReceived`, `NewConnectionsReceived`, or `UINotificationReceived`. Inserted into the db directly (not via the queue). |

### Frontend analytics states

The metrics service also owns the `analytics_states` table, written through the OHTTP gateway `POST /analytics/ohttp`, which the mobile app reaches only through a third-party relay. It is not a metric row: it holds the latest validated state of one journey instance or one calendar bucket under a random, expiring client id, with no timestamp and no per-user attribute beyond platform, release line and phone country prefix. Its contract, schema, validation rules and the daily expiry job (`ANALYTICS_EXPIRY_CRON`, `ANALYTICS_GRACE_DAYS`, `ANALYTICS_SETTLE_DAYS`, `ANALYTICS_RETENTION_DAYS`) are documented in `docs/analytics/system.md`, section 4.
