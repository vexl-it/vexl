# Backend metrics

All backend services report metrics as `MetricsMessage`s pushed to a BullMQ queue. The metrics service consumes the queue and inserts each message into the `metrics` table (`name`, `uuid`, `value`, `timestamp`, `type`, `attributes` jsonb). The only exception is the notification interaction endpoint, which the metrics service writes to the table directly.

- `type` is `Increment` (event counter, `value` defaults to 1) or `Total` (gauge — absolute value at report time).
- Gauges are reported periodically. They run as a Redis-locked scheduled task (only one replica runs each tick) on each service's `REPORT_GAUGES_CRON` cron pattern (default `0 * * * *`, hourly at minute 0 UTC).

**Keep this document in sync**: when a metric or its attributes change, or a new one is added, update this file.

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
| `VERIFICATION_CREATE` | Increment | `outcome` only (see below) | One event per Prelude create outcome or local denial. A failed finalization also reports a separate `guard_error`. |

### Verification protection

Login, adding a phone and account deletion share one guard. It runs after validation and skips dummy flows and code checks. Only the following fixed outcomes are recorded. There are no common attributes, destinations, hashes, session identifiers, IPs, raw reasons or request headers.

- `success` and `retry` are distinct Prelude statuses. Only success creates local verification state.
- `suspicious` means Prelude returned both `blocked` and `suspicious`. Other blocks are `in_block_list`, `invalid_number`, `repeated_attempts` or `other_block`. `provider_error` covers transport failures, timeouts and unusable responses.
- `in_flight` and `cooldown` count creates suppressed locally. Neither extends a timer. `guard_error` counts Redis admission or finalization problems, including lost ownership. Keep it separate from provider and suppression totals. These counters cannot establish delivery or actual charges.

**Before deploying user-service**, provision `SECRET_VERIFICATION_HMAC_KEY` in the deployment secret store. Generate 32 random bytes, encode as base64 and use a separate secret per environment. All replicas must share the same secret, `REDIS_URL` and `REDIS_NAMESPACE_PREFIX`. The service rejects missing or short keys at startup. The committed dummy-login key is for local development only. Coordinate rotations across replicas. Changing the key starts fresh history and mixed keys split the guard.

A 30-second Redis lease covers one create, with automatic SDK retries disabled and a 15-second deadline. Redis holds only a purpose-specific HMAC of the normalized destination in the key and an expiring ownership token or constant marker in the value. The first suspicious decision blocks creates for 60 seconds. Each new suspicious provider decision within ten minutes of the previous one blocks for five minutes and resets the ten-minute history. Contention, cooldown and unavailable admission return `MaxAttemptsReached` without a session. Failed finalization preserves the original provider result. The lease expires independently, but a failed write can lose a cooldown. Metrics delivery also depends on Redis.

In backoffice, use **Admins → Edit sections** to grant **Verification** to authorized passkeys. Existing Analytics access alone does not grant access. Open **Verification** directly from the sidebar and select **Refresh** to reload the latest complete minute. The chart shows 24 hourly buckets in UTC. The table compares the last hour with the last 24 hours for every outcome. Counts below 20 appear as `<20` or gaps. This is a global view without country or platform filters. Use the alert for minute-scale spikes.

### Activate the verification fraud alert

Provisioning is external. In Grafana Alerting, create one rule per environment named **Prelude verification fraud spike**.

1. Run [verification-fraud.sql](../apps/metrics-service/alerts/verification-fraud.sql) in code mode against the read-only metrics PostgreSQL data source. Choose Table format. The query returns one integer, `firing`. Set the condition to **above 0**, evaluate every 15 seconds, and set the pending period to zero.
2. Route to the backend on-call contact. Group by rule and environment only, with a one-hour repeat interval. Use the summary “Prelude blocked at least 20 suspected-fraud creates in a rolling minute. Check verification outcomes and Redis health.” Route query errors to the monitoring owner.
3. Preview the query, test the contact point and enable the rule. The query keeps one incident active for ten minutes after the last qualifying window. It checks every sequence of 20 suspicious decisions less than 60 seconds apart from first to last, including across minute boundaries. Local denials never trigger it. Ingestion delays over ten minutes can hide a spike.
4. On alert, compare `suspicious` with `cooldown`, `in_flight`, `success` and `guard_error`. If suppression drops unexpectedly, check Redis health, replica rollout consistency and metrics queue lag. Escalate continued provider blocks to the abuse responder. Use aggregate counts only.

For local integration tests, run a disposable Redis 6 on loopback port 16379 (`docker run --rm -p 127.0.0.1:16379:6379 redis:6`). Run `pnpm --filter @vexl-next/user-service test --runInBand verificationGuard` and, with the usual test PostgreSQL running, `pnpm --filter @vexl-next/metrics-service test --runInBand verificationFraudAlert`. Both use synthetic data.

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
