'use client'

import {BackofficeLayout} from '@/src/components/BackofficeLayout'
import {RateLimitDashboard} from '@/src/components/RateLimitDashboard'
import {
  Alert,
  Button,
  EmptyState,
  Page,
  PageHeader,
  RefreshIcon,
  SegmentedControl,
  StatusMessage,
} from '@/src/components/ui'
import {type RangeHours, RateLimitSnapshot} from '@/src/services/rateLimits'
import {Array, Schema} from 'effect'
import {useEffect, useState} from 'react'

export default function RateLimitsPage(): React.ReactElement {
  return (
    <BackofficeLayout section="rateLimits">
      <Monitor />
    </BackofficeLayout>
  )
}

function Monitor(): React.ReactElement {
  const [hours, setHours] = useState<RangeHours>('1')
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState<RateLimitSnapshot & {hours: RangeHours}>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    const load = async (): Promise<void> => {
      if (signal.aborted) return
      setLoading(true)
      try {
        const response = await fetch('/api/admin/rate-limits?hours=' + hours, {
          signal,
          cache: 'no-store',
        })
        if (signal.aborted) return
        if (!response.ok) {
          setData(undefined)
          setError(
            response.status === 503
              ? 'Check the Prometheus URL and namespace on the Backoffice server. The scrape interval must match Prometheus and be between 1 and 59 seconds.'
              : response.status === 401 || response.status === 403
                ? 'Sign in with a passkey that has Rate limits access.'
                : 'Metrics unavailable. Retrying in one minute.'
          )
          return
        }
        const snapshot = Schema.decodeUnknownSync(RateLimitSnapshot)(
          await response.json()
        )
        if (!signal.aborted) {
          setData({...snapshot, hours})
          setError('')
        }
      } catch {
        if (!signal.aborted) {
          setData(undefined)
          setError('Metrics unavailable. Retrying in one minute.')
        }
      } finally {
        if (!signal.aborted) setLoading(false)
      }
    }
    void load()
    const timer = setInterval(() => {
      if (!document.hidden) void load()
    }, 60000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [hours, refresh])

  return (
    <Page>
      <PageHeader
        title="Rate limits"
        description="Monitor rolling 24-hour limits and see which endpoints are closest to their cap."
        actions={
          <>
            <SegmentedControl<RangeHours>
              label="Time range"
              value={data?.hours ?? hours}
              onChange={setHours}
              options={[
                {value: '1', label: '1h'},
                {value: '6', label: '6h'},
                {value: '24', label: '24h'},
              ]}
            />
            <Button
              icon={<RefreshIcon />}
              loading={loading}
              onClick={() => {
                setRefresh((n) => n + 1)
              }}
            >
              Refresh
            </Button>
          </>
        }
      />
      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !data ? (
        <StatusMessage loading>Loading rate limits…</StatusMessage>
      ) : !Array.some(
          data.endpoints,
          (row) =>
            row.peak !== null || Array.some(row.samples, (s) => s !== null)
        ) ? (
        <EmptyState
          title="No metrics reported"
          description="Check the Prometheus namespace and service scrapes. Monitoring refreshes every minute."
        />
      ) : (
        <>
          <RateLimitDashboard data={data} />
          <p className="text-xs text-ink-muted">
            Counts are estimates from Prometheus. Only requests evaluated by the
            limiter are included.
          </p>
        </>
      )}
    </Page>
  )
}
