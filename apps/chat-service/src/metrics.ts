// TODO

import {SqlClient, SqlSchema} from '@effect/sql'
import {type ServerVisibleMessageType} from '@vexl-next/domain/src/general/messaging'
import {generateUuid} from '@vexl-next/domain/src/utility/Uuid.brand'
import {shouldDisableMetrics} from '@vexl-next/server-utils/src/commonConfigs'
import {type CommonMetricAttributes} from '@vexl-next/server-utils/src/metrics/commonMetricAttributesFromHeaders'
import {MetricsMessage} from '@vexl-next/server-utils/src/metrics/domain'
import {type MetricsClientService} from '@vexl-next/server-utils/src/metrics/MetricsClientService'
import {reportMetricForked} from '@vexl-next/server-utils/src/metrics/reportMetricForked'
import {makeRepeatingTaskLayer} from '@vexl-next/server-utils/src/repeatingTask'
import {Effect, flow, Option, pipe, Schema} from 'effect'
import {reportGaugesCronConfig} from './configs'

const MESSAGE_SENT = 'MESSAGE_SENT'
const MESSAGE_FETCHED_AND_REMOVED = 'MESSAGE_FETCHED_AND_REMOVED'
const MESSAGE_EXPIRED = 'MESSAGE_EXPIRED'
const TOTAL_INBOXES_WITH_UNREAD_MESSAGES = 'TOTAL_INBOXES_WITH_UNREAD_MESSAGES'
const TOTAL_INBOXES = 'TOTAL_INBOXES'

const REQUEST_SENT = 'REQUEST_SENT'
const REQUEST_CANCEL = 'REQUEST_CANCELED'
const REQUEST_APPROVED = 'REQUEST_APPROVED'
const REQUEST_REJECTED = 'REQUEST_REJECTED'
const CHAT_CLOSED = 'CHAT_CLOSED'

export const reportRequestSent = (
  number: number,
  attributes: CommonMetricAttributes
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: REQUEST_SENT,
      attributes,
    })
  )

export const reportRequestCanceled = (
  number: number,
  attributes: CommonMetricAttributes
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: REQUEST_CANCEL,
      attributes,
    })
  )

export const reportRequestApproved = (
  number: number,
  attributes: CommonMetricAttributes
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: REQUEST_APPROVED,
      attributes,
    })
  )

export const reportRequestRejected = (
  number: number,
  attributes: CommonMetricAttributes
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: REQUEST_REJECTED,
      attributes,
    })
  )

export const reportRequestMetricsByMessageType = (
  messageType: ServerVisibleMessageType,
  attributes: CommonMetricAttributes
): Effect.Effect<void, never, MetricsClientService> => {
  switch (messageType) {
    case 'REQUEST_MESSAGING':
      return reportRequestSent(1, attributes)
    case 'APPROVE_MESSAGING':
      return reportRequestApproved(1, attributes)
    case 'DISAPPROVE_MESSAGING':
      return reportRequestRejected(1, attributes)
    case 'CANCEL_REQUEST_MESSAGING':
      return reportRequestCanceled(1, attributes)
    default:
      return Effect.void
  }
}

export const reportChatClosed = (
  number: number,
  attributes: CommonMetricAttributes
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: CHAT_CLOSED,
      attributes,
    })
  )

export const reportMessageSent = (
  number: number,
  attributes: CommonMetricAttributes
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: MESSAGE_SENT,
      attributes,
    })
  )

export const reportMessageFetchedAndRemoved = (
  number: number,
  messageAgeSeconds: number | 'unknown',
  commonMetricAttributes: CommonMetricAttributes
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      value: number,
      uuid: generateUuid(),
      timestamp: new Date(),
      name: MESSAGE_FETCHED_AND_REMOVED,
      attributes: {...commonMetricAttributes, messageAgeSeconds},
    })
  )

export const reportMessageExpired = (
  number: number
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: MESSAGE_EXPIRED,
    })
  )

const reportInboxesWithUnreadMessages = (
  number: number
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: TOTAL_INBOXES_WITH_UNREAD_MESSAGES,
    })
  )

const reportTotalInboxes = (
  number: number
): Effect.Effect<void, never, MetricsClientService> =>
  reportMetricForked(
    new MetricsMessage({
      uuid: generateUuid(),
      value: number,
      timestamp: new Date(),
      name: TOTAL_INBOXES,
    })
  )

const reportGaugesTask = Effect.gen(function* () {
  if (yield* shouldDisableMetrics) {
    return
  }
  const sql = yield* SqlClient.SqlClient

  const queryTotalInboxes = SqlSchema.findOne({
    Request: Schema.Null,
    Result: Schema.Struct({count: Schema.NumberFromString}),
    execute: () => sql`
      SELECT
        count(*) AS COUNT
      FROM
        inbox
    `,
  })(null).pipe(
    Effect.map(
      flow(
        Option.map((r) => r.count),
        Option.getOrElse(() => 0)
      )
    ),
    Effect.flatMap(reportTotalInboxes)
  )

  const queryUnreadInboxes = SqlSchema.findOne({
    Request: Schema.Null,
    Result: Schema.Struct({count: Schema.NumberFromString}),
    execute: () => sql`
      SELECT
        count(*) AS COUNT
      FROM
        (
          SELECT
            inbox.id,
            count(*)
          FROM
            inbox
            INNER JOIN public.message m ON inbox.id = m.inbox_id
          GROUP BY
            inbox.id
        ) AS a
    `,
  })(null).pipe(
    Effect.map(
      flow(
        Option.map((r) => r.count),
        Option.getOrElse(() => 0)
      )
    ),
    Effect.flatMap(reportInboxesWithUnreadMessages)
  )

  yield* pipe(
    Effect.zip(
      Effect.logInfo('Reporting metrics'),
      Effect.all([queryTotalInboxes, queryUnreadInboxes])
    ),
    Effect.tapError((e) => Effect.logWarning(`Error reporting metrics`, e)),
    Effect.tap(() => Effect.logInfo('Metrics reported')),
    Effect.ignore,
    Effect.withSpan('Report metrics')
  )
})

export const reportMetricsLayer = makeRepeatingTaskLayer({
  queueName: 'chat-service-report-gauges',
  jobName: 'report_gauges',
  cronPattern: reportGaugesCronConfig,
  lockResource: 'chatService:reportGauges',
  lockDuration: '10 minutes',
  task: reportGaugesTask,
})
