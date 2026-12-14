import {SqlClient} from '@effect/sql'
import {analyticsStateMaxAgeDays} from '@vexl-next/analytics-definitions/src/core'
import {analyticsDefinitions} from '@vexl-next/analytics-definitions/src/registry'
import {makeRepeatingTaskLayer} from '@vexl-next/server-utils/src/repeatingTask'
import {Effect, Record} from 'effect'
import {
  analyticsExpiryCronConfig,
  analyticsRetentionDaysConfig,
  analyticsWindowConfig,
} from './configs'
import {MetricsDbService} from './db/MetricsDbService'
import {todayDay} from './utils/analyticsStateRules'

export const expireAnalyticsStatesTask = Effect.gen(function* () {
  const today = yield* todayDay
  const sql = yield* SqlClient.SqlClient
  yield* sql`
    DELETE FROM diagnostic_reports
    WHERE
      DAY <= ${today}::date - 30
  `
  const db = yield* MetricsDbService
  const window = yield* analyticsWindowConfig
  const retentionDays = yield* analyticsRetentionDaysConfig

  yield* Effect.forEach(Record.values(analyticsDefinitions), (definition) =>
    db
      .expireAnalyticsStateIds({
        name: definition.name,
        maxAgeDays: analyticsStateMaxAgeDays(definition, window),
        today,
      })
      .pipe(
        Effect.tap((count) =>
          Effect.log(`Expired ${count} ${definition.name} analytics state ids`)
        )
      )
  )

  const deleted = yield* db.deleteExpiredAnalyticsStates({retentionDays, today})
  yield* Effect.log(
    `Deleted ${deleted} analytics states older than ${retentionDays} days`
  )
})

export const AnalyticsExpiryWorkerLayer = makeRepeatingTaskLayer({
  queueName: 'metrics-service-analytics-expiry',
  jobName: 'analytics_expiry',
  cronPattern: analyticsExpiryCronConfig,
  lockResource: 'metricsService:analyticsExpiry',
  lockDuration: '10 minutes',
  task: expireAnalyticsStatesTask,
})
