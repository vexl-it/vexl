'use client'

import {
  BucketBarChart,
  ChartCard,
  DataTable,
  seriesTable,
} from '@/src/components/analytics/charts'
import {BackofficeLayout} from '@/src/components/BackofficeLayout'
import {
  CHART_MUTED,
  CHART_NEGATIVE,
  CHART_POSITIVE,
  CHART_PRIMARY,
} from '@/src/components/chartTheme'
import {
  Button,
  EmptyState,
  Page,
  PageHeader,
  RefreshIcon,
  StatusMessage,
} from '@/src/components/ui'
import {requestJson} from '@/src/services/adminFetch'
import {VerificationData} from '@/src/services/verification'
import {Array, Schema} from 'effect'
import {useEffect, useState} from 'react'

const SERIES = [
  {key: 'success', label: 'Prelude success', color: CHART_POSITIVE},
  {key: 'suspicious', label: 'Suspected fraud', color: CHART_NEGATIVE},
  {key: 'cooldown', label: 'Cooldown', color: CHART_PRIMARY},
  {key: 'in_flight', label: 'Already in flight', color: CHART_MUTED},
]

export default function VerificationPage() {
  return (
    <BackofficeLayout section="verification">
      <VerificationOverview />
    </BackofficeLayout>
  )
}

function VerificationOverview() {
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState<VerificationData | 'failed'>()

  useEffect(() => {
    const controller = new AbortController()
    void requestJson('/api/admin/verification', {signal: controller.signal})
      .then(Schema.decodeUnknownSync(VerificationData))
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setData('failed')
      })
    return () => {
      controller.abort()
    }
  }, [refresh])

  return (
    <Page>
      <PageHeader
        title="Verification"
        description="Requests for login, adding a phone and account deletion. Each request counts separately. Groups below 20 are hidden."
        actions={
          <Button
            icon={<RefreshIcon className="size-4" />}
            loading={data === undefined}
            onClick={() => {
              setData(undefined)
              setRefresh((value) => value + 1)
            }}
          >
            Refresh
          </Button>
        }
      />
      {data === undefined ? (
        <StatusMessage loading>Loading verification activity…</StatusMessage>
      ) : data === 'failed' ? (
        <StatusMessage>
          Could not load verification activity. Try refreshing.
        </StatusMessage>
      ) : (
        <VerificationCharts {...data} />
      )}
    </Page>
  )
}

function VerificationCharts({asOf, hourly, breakdown}: VerificationData) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">
        Last 24 hours through {asOf.slice(0, 16).replace('T', ' ')} UTC
      </p>
      <ChartCard
        title="Hourly verification activity"
        population="verification"
        note="Times mark the start of each hour in UTC. Only Prelude can flag suspected fraud. The guard stops requests during a cooldown or while another request is in flight."
        table={seriesTable(SERIES, hourly, 'count', 'Hour (UTC)')}
      >
        {Array.some(hourly, (point) =>
          Array.some(Object.values(point.values), (count) => count !== null)
        ) ? (
          <BucketBarChart
            series={SERIES}
            points={hourly}
            format="count"
            timeAxis
          />
        ) : (
          <EmptyState
            title="No hourly counts to show"
            description="Each of the four charted outcomes has fewer than 20 requests per hour. See the table below for daily totals."
          />
        )}
      </ChartCard>
      <ChartCard
        title="Verification outcomes"
        population="verification"
        note="A guard error can occur before or after a provider call. Count these separately from requests blocked locally."
      >
        <DataTable data={breakdown} />
      </ChartCard>
    </div>
  )
}
