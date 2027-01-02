import {Effect, Metric, MetricLabel} from 'effect/index'
import {type RateLimitResponse} from './utils/rateLimitingRedisUtils'

export interface EndpointLimit {
  readonly limit: number
  readonly initialize: Effect.Effect<void>
  readonly publishPeak: Effect.Effect<void>
  readonly report: (result: RateLimitResponse) => Effect.Effect<void>
}

export const makeRateLimitMetrics = ({
  service,
  method,
  path,
  operation,
  limit,
}: {
  service: string
  method: string
  path: string
  operation: string
  limit: number
}): EndpointLimit => {
  const labels = [
    MetricLabel.make('rate_limit_service', service),
    MetricLabel.make('operation', operation),
    MetricLabel.make('method', method),
    MetricLabel.make('route', path),
    MetricLabel.make('limit', String(limit)),
  ]
  const counter = (name: string): Metric.Metric.Counter<number> =>
    Metric.taggedWithLabels(Metric.counter(name), labels)
  const peakUsage = Metric.taggedWithLabels(
    Metric.gauge('rate_limit_peak_usage'),
    labels
  )
  let peak = 0
  const allowed = counter('rate_limit_request_allowed_total')
  const near = counter('rate_limit_request_near_limit_total')
  const blocked = counter('rate_limit_request_limited_total')

  return {
    limit,
    // Publish quiet endpoints and give Prometheus a baseline before the first block.
    initialize: Effect.forEach(
      [allowed, near, blocked],
      (metric) => Metric.incrementBy(metric, 0),
      {discard: true}
    ),
    publishPeak: Effect.suspend(() => {
      const completed = peak
      peak = 0
      return Metric.set(peakUsage, completed)
    }),
    report: (result) =>
      Effect.suspend(() => {
        peak = Math.max(peak, Math.min(limit, result.currentCallCount))
        if (!result.allowed) return Metric.increment(blocked)
        if (result.currentCallCount < limit * 0.8)
          return Metric.increment(allowed)
        return Effect.zipRight(
          Metric.increment(allowed),
          Metric.increment(near)
        )
      }),
  }
}
