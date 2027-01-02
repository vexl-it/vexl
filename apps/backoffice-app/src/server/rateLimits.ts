import {
  type RangeHours,
  type RateLimitSnapshot,
} from '@/src/services/rateLimits'
import {Array, Schema} from 'effect'

const identifier = Schema.String.pipe(
  Schema.pattern(/^[a-zA-Z][a-zA-Z0-9_-]{0,99}$/)
)
const count = Schema.NumberFromString.pipe(
  Schema.finite(),
  Schema.nonNegative()
)
const decodeMatrix = Schema.decodeUnknownSync(
  Schema.Struct({
    status: Schema.Literal('success'),
    data: Schema.Struct({
      resultType: Schema.Literal('matrix'),
      result: Schema.Array(
        Schema.Struct({
          metric: Schema.Struct({
            rate_limit_service: Schema.String.pipe(
              Schema.pattern(/^[a-zA-Z][a-zA-Z0-9 _-]{0,99}$/)
            ),
            operation: identifier,
            method: Schema.Literal(
              'GET',
              'POST',
              'PUT',
              'PATCH',
              'DELETE',
              'HEAD',
              'OPTIONS'
            ),
            limit: count,
            decision: Schema.Literal('allowed', 'near', 'blocked', 'peak'),
          }),
          values: Schema.Array(Schema.Tuple(Schema.Number, count)),
        })
      ),
    }),
  })
)

const steps = {'1': 2, '6': 10, '24': 30}
const decodeScrapeSeconds = Schema.decodeUnknownSync(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 120))
)

export const loadRateLimits = async (
  base: string,
  namespace: string,
  hours: RangeHours,
  now = Date.now()
): Promise<RateLimitSnapshot> => {
  const stepMinutes = steps[hours]
  const step = stepMinutes * 60
  const end = Math.floor(now / 60000) * 60
  const start = end - Number(hours) * 3600 + step
  const times = Array.makeBy(
    1 + (end - start) / step,
    (i) => (start + i * step) * 1000
  )
  const labels = 'rate_limit_service, operation, method, limit'
  const selector = `{namespace=${JSON.stringify(namespace)},operation!=""}`
  const scrapeSeconds = decodeScrapeSeconds(
    process.env.PROMETHEUS_SCRAPE_INTERVAL_SECONDS ?? '30'
  )
  // Share one scrape across adjacent buckets so a boundary increment is counted.
  const window = `[${step + scrapeSeconds}s]`
  const series = (metric: string, decision: string): string =>
    `label_replace(sum by (${labels}) (rate(rate_limit_request_${metric}_total${selector}${window})) * ${step}, "decision", "${decision}", "", "")`

  const url = new URL(base.replace(/\/$/, '') + '/api/v1/query_range')
  url.search = new URLSearchParams({
    query: [
      series('allowed', 'allowed'),
      series('near_limit', 'near'),
      series('limited', 'blocked'),
      `label_replace(max by (${labels}) (max_over_time(rate_limit_peak_usage${selector}[${stepMinutes}m])), "decision", "peak", "", "")`,
    ].join(' or '),
    start: String(start),
    end: String(end),
    step: String(step),
  }).toString()
  const response = await fetch(url, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new MetricsUnavailable()
  const {data} = decodeMatrix(await response.json())
  const groups = Array.groupBy(data.result, ({metric: m}) =>
    JSON.stringify([m.rate_limit_service, m.operation, m.method, m.limit])
  )
  const endpoints = Array.map(Object.values(groups), (group) => {
    const {
      rate_limit_service: service,
      operation,
      method,
      limit,
    } = group[0].metric
    const counters = new Map(
      Array.map(group, ({metric, values}) => [metric.decision, new Map(values)])
    )
    const samples = Array.map(times, (time) => {
      const allowed = counters.get('allowed')?.get(time / 1000)
      const near = counters.get('near')?.get(time / 1000)
      const blocked = counters.get('blocked')?.get(time / 1000)
      if (allowed === undefined || near === undefined || blocked === undefined)
        return null
      return {allowed, near, blocked}
    })
    const peak = Math.max(0, ...(counters.get('peak')?.values() ?? []))
    return {service, operation, method, limit, samples, peak: peak || null}
  })
  return {times, stepMinutes, endpoints}
}

class MetricsUnavailable extends Schema.TaggedError<MetricsUnavailable>()(
  'MetricsUnavailable',
  {}
) {}
