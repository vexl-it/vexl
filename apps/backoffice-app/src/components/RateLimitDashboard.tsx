'use client'

import {formatNumber, formatTime} from '@/src/services/format'
import {type Decisions, type RateLimitSnapshot} from '@/src/services/rateLimits'
import {Array, pipe} from 'effect'
import {useState} from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  CHART_AXIS,
  CHART_GRID,
  CHART_MUTED,
  CHART_NEGATIVE,
  CHART_POSITIVE,
  CHART_PRIMARY,
} from './chartTheme'
import {EndpointLimits} from './EndpointLimits'
import {
  Alert,
  Card,
  EmptyState,
  SearchInput,
  SegmentedControl,
  Select,
  StatCard,
} from './ui'

const sum = (samples: ReadonlyArray<Decisions | null>): Decisions =>
  Array.reduce(samples, {allowed: 0, near: 0, blocked: 0}, (a, s) =>
    s === null
      ? a
      : {
          allowed: a.allowed + s.allowed,
          near: a.near + s.near,
          blocked: a.blocked + s.blocked,
        }
  )

const count = (value: number): string => formatNumber(Math.round(value))
const serviceName = (name: string): string =>
  name
    .replace(/[ _-]service( - (prod|stage|dev))?$/i, '')
    .replace(/_/g, ' ')
    .toLowerCase()
const operationName = (name: string): string => {
  if (name === 'initVerification') return 'Start login verification'
  if (name === 'initEraseUser') return 'Start account deletion'
  return name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase())
}
const compact = new Intl.NumberFormat('en', {notation: 'compact'})

export function RateLimitDashboard({
  data,
}: {
  readonly data: RateLimitSnapshot
}): React.ReactElement {
  const [service, setService] = useState('')
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'limits' | 'activity'>('limits')
  const [mode, setMode] = useState<'all' | 'pressure'>('all')
  const services = Array.dedupe(
    Array.map(data.endpoints, (e) => e.service)
  ).sort()
  const rows = pipe(
    data.endpoints,
    Array.filter(
      (e) =>
        (!service || e.service === service) &&
        (
          e.operation +
          ' ' +
          operationName(e.operation) +
          ' ' +
          serviceName(e.service)
        )
          .toLowerCase()
          .includes(search.trim().toLowerCase())
    ),
    Array.map((e) => ({
      ...e,
      ...sum(e.samples),
      hasActivityData: Array.some(e.samples, (s) => s !== null),
      label: operationName(e.operation),
      serviceLabel: serviceName(e.service),
    }))
  )
  const {allowed, near, blocked} = sum(rows)
  const hasActivityData = Array.some(rows, (row) => row.hasActivityData)
  const total = allowed + blocked
  const chart = Array.map(data.times, (time, i) => {
    const samples = Array.map(rows, (e) => e.samples[i])
    const values = sum(samples)
    return {
      time: formatTime(time),
      ...(Array.some(samples, (s) => s !== null)
        ? {
            normal: Math.max(0, values.allowed - values.near),
            near: values.near,
            blocked: values.blocked,
          }
        : {normal: null, near: null, blocked: null}),
    }
  })
  const partial = Array.some(rows, (row) =>
    Array.some(row.samples, (s) => s === null)
  )
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<'limits' | 'activity'>
          label="Rate limit view"
          value={view}
          onChange={setView}
          options={[
            {value: 'limits', label: 'Endpoint limits'},
            {value: 'activity', label: 'Activity'},
          ]}
        />
        <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-[12rem_16rem]">
          <Select
            className="capitalize"
            aria-label="Service"
            value={service}
            onChange={(e) => {
              setService(e.target.value)
            }}
          >
            <option value="">All services</option>
            {Array.map(services, (s) => (
              <option key={s} value={s}>
                {serviceName(s)}
              </option>
            ))}
          </Select>
          <SearchInput
            className="w-full sm:w-64"
            aria-label="Search endpoints"
            placeholder="Search endpoints"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
            }}
          />
        </div>
        <p className="text-xs font-medium text-ink-muted">
          Through {formatTime(data.times[data.times.length - 1])} · Refreshes
          every minute
        </p>
      </div>
      {!Array.isNonEmptyArray(rows) ? (
        <EmptyState
          title="No matching endpoints"
          description="Try another search or service."
        />
      ) : (
        <>
          {!!partial && (
            <Alert tone="warning">
              {hasActivityData
                ? 'Some intervals have no samples. Totals include only reported data. Older limits may appear during a rollout.'
                : 'No activity samples yet. Peak usage is shown where available.'}
            </Alert>
          )}
          <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Requests checked"
              value={hasActivityData ? count(total) : '—'}
              hint={
                rows.length === 1
                  ? '1 endpoint limit'
                  : `${rows.length} endpoint limits`
              }
            />
            <StatCard
              label="Allowed"
              value={hasActivityData ? count(allowed) : '—'}
              hint="Includes near limit"
            />
            <StatCard
              label="Near limit"
              value={
                <span className={near > 0 ? 'text-focus' : undefined}>
                  {hasActivityData ? count(near) : '—'}
                </span>
              }
              hint="80–100% of limit"
            />
            <StatCard
              label="Blocked"
              value={
                <span className={blocked > 0 ? 'text-danger-ink' : undefined}>
                  {hasActivityData ? count(blocked) : '—'}
                </span>
              }
              hint={
                !hasActivityData
                  ? 'No samples'
                  : total > 0
                    ? `${((100 * blocked) / total).toFixed(2)}% of requests`
                    : 'No traffic'
              }
            />
          </div>
          {view === 'limits' ? (
            <EndpointLimits rows={rows} />
          ) : (
            <Card
              title="Request activity"
              description={`Estimated requests per ${data.stepMinutes} minutes · local time`}
              actions={
                <SegmentedControl<'all' | 'pressure'>
                  label="Chart series"
                  value={mode}
                  onChange={setMode}
                  options={[
                    {value: 'all', label: 'All traffic'},
                    {value: 'pressure', label: 'Near & blocked'},
                  ]}
                />
              }
            >
              <div className="h-56">
                <ResponsiveContainer
                  width="100%"
                  height="100%"
                  initialDimension={{width: 760, height: 224}}
                >
                  <BarChart
                    data={chart}
                    margin={{top: 8, right: 8, left: 0, bottom: 0}}
                  >
                    <CartesianGrid vertical={false} stroke={CHART_GRID} />
                    <XAxis
                      dataKey="time"
                      tick={{fontSize: 11, fill: CHART_MUTED}}
                      minTickGap={24}
                      tickLine={false}
                      axisLine={{stroke: CHART_AXIS}}
                    />
                    <YAxis
                      width={48}
                      allowDecimals={false}
                      tickFormatter={(value: number) => compact.format(value)}
                      tick={{fontSize: 11, fill: CHART_MUTED}}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{fill: CHART_GRID}}
                      formatter={(value) => count(Number(value))}
                    />
                    {mode === 'all' && (
                      <Bar
                        dataKey="normal"
                        name="Below 80%"
                        stackId="requests"
                        fill={CHART_POSITIVE}
                        isAnimationActive={false}
                      />
                    )}
                    <Bar
                      dataKey="near"
                      name="Near limit"
                      stackId="requests"
                      fill={CHART_PRIMARY}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="blocked"
                      name="Blocked"
                      stackId="requests"
                      fill={CHART_NEGATIVE}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 flex justify-center flex-wrap gap-4 text-xs font-medium text-ink-muted">
                {mode === 'all' && (
                  <span>
                    <span className="inline-block size-2.5 rounded-sm bg-success-ink" />{' '}
                    Below 80%
                  </span>
                )}
                <span>
                  <span className="inline-block size-2.5 rounded-sm bg-focus" />{' '}
                  Near limit
                </span>
                <span>
                  <span className="inline-block size-2.5 rounded-sm bg-danger" />{' '}
                  Blocked
                </span>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  )
}
