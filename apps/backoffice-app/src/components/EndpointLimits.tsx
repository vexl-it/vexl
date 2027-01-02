import {formatNumber} from '@/src/services/format'
import {type Decisions, type RateLimitSnapshot} from '@/src/services/rateLimits'
import {Array} from 'effect'
import {useState} from 'react'
import {Badge, Card, SortTh, Table, Td, Tr, type SortState} from './ui'

type Endpoint = RateLimitSnapshot['endpoints'][number] &
  Decisions & {
    readonly label: string
    readonly serviceLabel: string
    readonly hasActivityData: boolean
  }

type Column = 'label' | 'limit' | 'usage' | 'checked' | 'near' | 'blocked'

function Usage({
  peak,
  limit,
}: {
  readonly peak: number | null
  readonly limit: number
}): React.ReactElement {
  if (peak === null || limit <= 0)
    return <span className="text-xs text-ink-subtle">No peak reported</span>
  const percent = (peak / limit) * 100
  const label =
    percent < 1
      ? '<1%'
      : percent < 100 && percent >= 99.5
        ? '>99%'
        : Math.round(percent) + '%'
  return (
    <div className="min-w-40 space-y-1.5">
      <div className="flex justify-between gap-3 tabular-nums text-xs">
        <span className="text-ink-muted">
          <strong className="text-ink">{formatNumber(peak)}</strong> used
        </span>
        <span className="font-semibold">{label}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full min-w-px rounded-full ${percent >= 100 ? 'bg-danger' : percent >= 80 ? 'bg-focus' : 'bg-success-ink'}`}
          style={{width: percent + '%'}}
        />
      </div>
    </div>
  )
}

export function EndpointLimits({
  rows,
}: {
  readonly rows: readonly Endpoint[]
}): React.ReactElement {
  const [sort, setSort] = useState<SortState<Column>>({
    key: 'usage',
    descending: true,
  })
  const sorted = Array.map(rows, (row) => {
    const peak = row.blocked > 0 ? row.limit : row.peak
    return {
      ...row,
      peak,
      checked: row.allowed + row.blocked,
      usage: peak !== null && row.limit > 0 ? peak / row.limit : -1,
    }
  }).sort((a, b) => {
    const diff =
      sort.key === 'label'
        ? a.label.localeCompare(b.label)
        : a[sort.key] - b[sort.key]
    return (
      (sort.descending ? -diff : diff) ||
      b.blocked - a.blocked ||
      b.checked - a.checked ||
      a.label.localeCompare(b.label)
    )
  })
  const heading = (key: Column, text: string): React.ReactElement => (
    <SortTh
      sortKey={key}
      sort={sort}
      onSort={setSort}
      align={key === 'label' || key === 'usage' ? 'left' : 'right'}
    >
      {text}
    </SortTh>
  )
  return (
    <Card
      flush
      className="max-md:[&_thead]:sr-only max-md:[&_td]:px-0 max-md:[&_td]:py-0 max-md:[&_td]:text-left"
      title="Endpoint limits"
      description="Peak usage is the highest 24-hour count observed for one IP in the selected period, capped at the limit. Traffic totals cover all IPs."
    >
      <Table
        head={
          <>
            {heading('label', 'Endpoint')}
            {heading('limit', 'Per IP / 24h')}
            {heading('usage', 'Peak usage')}
            {heading('checked', 'Checked')}
            {heading('near', 'Near limit')}
            {heading('blocked', 'Blocked')}
          </>
        }
      >
        {Array.map(sorted, (row) => (
          <Tr
            className="max-md:grid max-md:grid-cols-4 max-md:gap-3 max-md:p-4"
            key={JSON.stringify([
              row.service,
              row.operation,
              row.method,
              row.limit,
            ])}
          >
            <Td className="max-md:col-span-4">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                {row.label}
                {!!row.hasActivityData && row.samples.at(-1) === null && (
                  <Badge tone="warning">Last seen earlier</Badge>
                )}
              </div>
              <div className="text-xs text-ink-muted">
                <span className="capitalize">{row.serviceLabel}</span> ·{' '}
                {row.method} ·{' '}
                <span className="break-all">{row.operation}</span>
              </div>
            </Td>
            <Td align="right" className="tabular-nums font-semibold">
              <span className="block text-xs font-medium text-ink-muted md:hidden">
                IP / 24h
              </span>
              {formatNumber(row.limit)}
            </Td>
            <Td className="max-md:col-span-4 max-md:row-start-3">
              <Usage peak={row.peak} limit={row.limit} />
            </Td>
            <Td align="right" className="tabular-nums">
              <span className="block text-xs font-medium text-ink-muted md:hidden">
                Checked
              </span>
              {row.hasActivityData
                ? formatNumber(Math.round(row.checked))
                : '—'}
            </Td>
            <Td align="right" className="tabular-nums">
              <span className="block text-xs font-medium text-ink-muted md:hidden">
                Near
              </span>
              {!row.hasActivityData ? (
                '—'
              ) : row.near > 0 ? (
                <Badge tone="warning">
                  {formatNumber(Math.round(row.near))}
                </Badge>
              ) : (
                '0'
              )}
            </Td>
            <Td align="right" className="tabular-nums">
              <span className="block text-xs font-medium text-ink-muted md:hidden">
                Blocked
              </span>
              {!row.hasActivityData ? (
                '—'
              ) : row.blocked > 0 ? (
                <Badge tone="danger">
                  {formatNumber(Math.round(row.blocked))}
                </Badge>
              ) : (
                '0'
              )}
            </Td>
          </Tr>
        ))}
      </Table>
    </Card>
  )
}
