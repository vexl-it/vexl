'use client'

import {
  formatValue,
  PERIOD_ADJECTIVE,
  type CoverageData,
} from '@/src/services/analytics/domain'
import {CHART_MUTED, CHART_PRIMARY} from '../../chartTheme'
import {
  BucketBarChart,
  ChartCard,
  seriesTable,
  StatTile,
  TimeSeriesChart,
  type ChartSeries,
} from '../charts'
import {useAnalyticsFilters} from '../filtersContext'
import {ViewData} from '../ViewData'

const SHARE: ChartSeries = {
  key: 'share',
  label: 'Share with analytics on',
  color: CHART_PRIMARY,
  format: 'pct',
}
const SHARE_SERIES = [SHARE]
const SHARE_TABLE_SERIES: readonly ChartSeries[] = [
  SHARE,
  {
    key: 'activeUsersOn',
    label: 'Active users with analytics on',
    color: CHART_PRIMARY,
  },
  {key: 'activeUsers', label: 'Active users', color: CHART_MUTED},
  {
    key: 'usersOn',
    label: 'All users with analytics on',
    color: CHART_PRIMARY,
  },
]
const SESSION_SERIES = [
  {key: 'on', label: 'Analytics on', color: CHART_PRIMARY},
  {key: 'off', label: 'Analytics off', color: CHART_MUTED},
]
const SESSION_TABLE_SERIES = [...SESSION_SERIES, SHARE]

const SESSION_NOTE =
  'A session is one time the app opens or comes back to the foreground and contacts our servers. Changing the setting adds one more.'
const NO_SETTING_NOTE =
  'Users on app versions without the setting count as off.'
const NO_BACKFILL_NOTE =
  'The user counts start on the day this shipped, there is no data from before.'

const partOf = (part: number | null, whole: number | null): string =>
  `${formatValue.count(part)} of ${formatValue.count(whole)}`

export function CoverageView() {
  return (
    <ViewData view="coverage">{(data) => <Coverage data={data} />}</ViewData>
  )
}

function Coverage({data}: {data: CoverageData}) {
  const {filters} = useAnalyticsFilters()

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <StatTile
          label="Users with analytics on"
          value={formatValue.count(data.usersOn)}
          population="backend"
          scope="noPlatform"
          hint={`Users whose app had analytics on the last time it contacted our servers, active or not. From the newest daily count. ${NO_SETTING_NOTE}`}
        />
        <StatTile
          label="Share of active users with analytics on"
          value={formatValue.pct(data.activeUsersShare)}
          population="backend"
          scope="noPlatform"
          hint={`${partOf(data.activeUsersOn, data.activeUsers)} active users. Active means the app contacted our servers in the last 30 days. From the newest daily count.`}
        />
        <StatTile
          label="Share of sessions with analytics on"
          value={formatValue.pct(data.sessionsShare)}
          population="backend"
          hint={`${partOf(data.sessionsOn, data.sessions)} sessions in the last 30 days. ${SESSION_NOTE}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Active users with analytics on"
          population="backend"
          scope="noPlatform"
          note={`Share of active users (the app contacted our servers in the last 30 days) whose app has analytics on, from the last daily count in each period. ${NO_SETTING_NOTE} ${NO_BACKFILL_NOTE}`}
          table={seriesTable(
            SHARE_TABLE_SERIES,
            data.activeUsersTrend,
            'count'
          )}
        >
          <TimeSeriesChart
            series={SHARE_SERIES}
            points={data.activeUsersTrend}
            format="pct"
          />
        </ChartCard>
        <ChartCard
          title={`${PERIOD_ADJECTIVE[filters.period]} sessions by analytics setting`}
          population="backend"
          note={`${SESSION_NOTE} Sessions from app versions without the setting, and from before it existed, count as off.`}
          table={seriesTable(SESSION_TABLE_SERIES, data.sessionsTrend, 'count')}
        >
          <BucketBarChart
            series={SESSION_SERIES}
            points={data.sessionsTrend}
            format="count"
            stacked
            timeAxis
          />
        </ChartCard>
      </div>
    </div>
  )
}
