import {
  MIN_GROUP_SIZE,
  type CoverageData,
} from '@/src/services/analytics/domain'
import {Array, Effect, Option} from 'effect'
import {addDays, bucketsOf, daysOf, today, type Bucket} from './buckets'
import {
  gaugeMetric,
  sumMetric,
  sumValues,
  type GaugeValue,
  type MetricValue,
  type QueryResult,
  type QueryScope,
} from './query'
import {
  countOrNull,
  inBucket,
  lastReported,
  percentOrNull,
  seriesOf,
} from './stats'

const ACTIVE_USERS = 'COUNT_OF_ACTIVE_USERS_BY_COUNTRY'
const ACTIVE_USERS_ON =
  'COUNT_OF_ACTIVE_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY'
const USERS_ON = 'COUNT_OF_USERS_WITH_ANALYTICS_CONSENT_BY_COUNTRY'

interface UserCounts {
  readonly usersOn: number
  readonly activeUsersOn: number
  readonly activeUsers: number
  // False before the consent counts shipped
  readonly reported: boolean
}

const userCountsIn = (
  gauges: readonly GaugeValue[],
  bucket: Bucket
): UserCounts => {
  const rows = Array.filter(gauges, inBucket(bucket))
  const sumOf = (name: string): number =>
    sumValues(rows, (gauge) => gauge.name === name)
  return {
    usersOn: sumOf(USERS_ON),
    activeUsersOn: sumOf(ACTIVE_USERS_ON),
    activeUsers: sumOf(ACTIVE_USERS),
    reported: Array.some(
      rows,
      (gauge) => gauge.name === USERS_ON || gauge.name === ACTIVE_USERS_ON
    ),
  }
}

type Split = Readonly<{
  on: number | null
  off: number | null
  share: number | null
}>

const isSmallGroup = (count: number): boolean =>
  count > 0 && count < MIN_GROUP_SIZE

// Next to the total, the on count or the share would give a small off side away
const splitOf = (on: number, all: number): Split => {
  const offIsSmall = isSmallGroup(all - on)
  return {
    on: offIsSmall ? null : countOrNull(on),
    off: countOrNull(all - on),
    share: offIsSmall ? null : percentOrNull(on, all),
  }
}

const activeUsersSplit = (counts: UserCounts): Split =>
  counts.reported
    ? splitOf(counts.activeUsersOn, counts.activeUsers)
    : {on: null, off: null, share: null}

const countIfReported = (counts: UserCounts, count: number): number | null =>
  counts.reported ? countOrNull(count) : null

// Rows from before the attribute existed have no analyticsConsent: off
const isOn = (session: MetricValue): boolean => session.key === 'true'

// The same window as the active users count
const ACTIVE_WINDOW_DAYS = 30

export const loadCoverage = (scope: QueryScope): QueryResult<CoverageData> =>
  Effect.gen(function* (_) {
    const {filters} = scope
    const buckets = bucketsOf(filters, 'backend')
    const days = daysOf(buckets)
    const sessionsQuery = {
      name: 'USER_REFRESH',
      by: 'analyticsConsent',
      dimensions: {country: 'clientCountryPrefix', platform: 'appPlatform'},
      scope,
    }

    const data = yield* _(
      Effect.all(
        {
          users: gaugeMetric({
            names: [ACTIVE_USERS, ACTIVE_USERS_ON, USERS_ON],
            pick: 'last',
            days,
            period: filters.period,
            country: 'countryPrefix',
            scope,
          }),
          sessions: sumMetric({
            ...sessionsQuery,
            days,
            period: filters.period,
          }),
          activeWindowSessions: sumMetric({
            ...sessionsQuery,
            days: {
              from: addDays(today(), 1 - ACTIVE_WINDOW_DAYS),
              to: addDays(today(), 1),
            },
          }),
        },
        {concurrency: 'unbounded'}
      )
    )

    const latest = Option.match(lastReported(buckets, data.users), {
      onNone: () => ({
        usersOn: 0,
        activeUsersOn: 0,
        activeUsers: 0,
        reported: false,
      }),
      onSome: (bucket) => userCountsIn(data.users, bucket),
    })
    const latestActiveUsers = activeUsersSplit(latest)
    const sessions = sumValues(data.activeWindowSessions)
    const latestSessions = splitOf(
      sumValues(data.activeWindowSessions, isOn),
      sessions
    )

    return {
      usersOn: countIfReported(latest, latest.usersOn),
      activeUsersOn: latestActiveUsers.on,
      activeUsers: countOrNull(latest.activeUsers),
      activeUsersShare: latestActiveUsers.share,
      sessionsOn: latestSessions.on,
      sessions: countOrNull(sessions),
      sessionsShare: latestSessions.share,
      activeUsersTrend: seriesOf(buckets, (bucket) => {
        const counts = userCountsIn(data.users, bucket)
        const split = activeUsersSplit(counts)
        return {
          share: split.share,
          activeUsersOn: split.on,
          activeUsers: countOrNull(counts.activeUsers),
          usersOn: countIfReported(counts, counts.usersOn),
        }
      }),
      sessionsTrend: seriesOf(buckets, (bucket) => {
        const rows = Array.filter(data.sessions, inBucket(bucket))
        return splitOf(sumValues(rows, isOn), sumValues(rows))
      }),
    }
  })
