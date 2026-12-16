import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {unixMillisecondsFromNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {RedisService} from '@vexl-next/server-utils/src/RedisService'
import {makeRepeatingTaskLayer} from '@vexl-next/server-utils/src/repeatingTask'
import {Duration, Effect} from 'effect'
import {OfferDbService} from './db/OfferDbService'
import {
  RegionalOfferCounts,
  regionalOfferCountsKey,
} from './utils/regionalOfferCounts'

const refreshIntervalMs = Duration.toMillis('24 hours')

export const refreshRegionalOfferCounts = Effect.gen(function* (_) {
  const db = yield* _(OfferDbService)
  const redis = yield* _(RedisService)
  const key = yield* _(regionalOfferCountsKey)
  const rows = yield* _(db.queryActiveOffersPerCountry())

  // Replace all regions atomically, including those that fell below the threshold.
  // Keep the last successful snapshot through two missed daily runs.
  yield* _(
    redis.set(RegionalOfferCounts)(key, rows, {
      expiresAt: unixMillisecondsFromNow(3 * refreshIntervalMs),
    })
  )
}).pipe(
  Effect.timeout('1 minute'),
  // The scheduler logs failures. Never include Redis data or database errors.
  Effect.mapError(
    () =>
      new UnexpectedServerError({
        message: 'Failed to refresh regional offer counts',
      })
  )
)

export const OfferStatsWorkerLayer = makeRepeatingTaskLayer({
  queueName: 'offer-service-regional-offer-counts',
  jobName: 'refresh_regional_offer_counts',
  intervalMs: Effect.succeed(refreshIntervalMs),
  lockResource: 'offerService:refreshRegionalOfferCounts',
  lockDuration: '5 minutes',
  task: refreshRegionalOfferCounts,
})
