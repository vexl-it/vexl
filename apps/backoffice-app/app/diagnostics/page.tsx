'use client'

import {BackofficeLayout} from '@/src/components/BackofficeLayout'
import {
  buttonClassName,
  Field,
  Input,
  SegmentedControl,
  Select,
} from '@/src/components/ui'
import {DiagnosticGroups} from '@/src/services/diagnostics'
import {Array, Schema} from 'effect'
import {useEffect, useState} from 'react'

const endpoint = '/api/admin/diagnostics'
const defaults = {
  platform: '',
  kind: '',
  version: '',
  days: '30',
  order: 'frequent',
}
export default function DiagnosticsPage(): React.ReactElement {
  const [filters, setFilters] = useState(defaults)
  const [result, setResult] = useState<{
    query: string
    groups: typeof DiagnosticGroups.Type | 'failed'
  }>()
  const query = new URLSearchParams(filters).toString()
  const groups = result?.query === query ? result.groups : undefined
  useEffect(() => {
    const controller = new AbortController()
    void fetch(`${endpoint}?${query}`, {signal: controller.signal})
      .then(async (response) =>
        Schema.decodeUnknownSync(DiagnosticGroups)(await response.json())
      )
      .then((groups) => {
        if (!controller.signal.aborted) setResult({query, groups})
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({query, groups: 'failed'})
      })
    return () => {
      controller.abort()
    }
  }, [query])
  return (
    <BackofficeLayout section="diagnostics">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="font-display text-3xl font-semibold">
          Mobile diagnostics
        </h1>
        <div className="flex gap-2">
          <a
            className={buttonClassName({variant: 'secondary'})}
            href={endpoint + '?' + query + '&download=filtered'}
            download
          >
            Download filtered
          </a>
          <a
            className={buttonClassName({variant: 'primary'})}
            href={endpoint + '?download=all'}
            download
          >
            Download all
          </a>
        </div>
      </div>
      <p className="mt-2 mb-6 text-sm text-ink-subtle">
        Up to 100 stacks shown. JSON downloads include every matching daily
        report and count from the last 30 days.
      </p>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Field label="Platform">
          <Select
            value={filters.platform}
            onChange={(e) => {
              setFilters({...filters, platform: e.target.value})
            }}
          >
            <option value="">All platforms</option>
            <option value="IOS">iOS</option>
            <option value="ANDROID">Android</option>
          </Select>
        </Field>
        <Field label="Report type">
          <Select
            value={filters.kind}
            onChange={(e) => {
              setFilters({...filters, kind: e.target.value})
            }}
          >
            <option value="">All reports</option>
            <option value="javascript">JavaScript crash</option>
            <option value="native">Native crash</option>
            <option value="handled">Handled error</option>
          </Select>
        </Field>
        <Field label="App version">
          <Input
            placeholder="All versions"
            value={filters.version}
            onChange={(e) => {
              if (/^[\d.]{0,10}$/.test(e.target.value))
                setFilters({...filters, version: e.target.value})
            }}
          />
        </Field>
        <Field label="Received">
          <Select
            value={filters.days}
            onChange={(e) => {
              setFilters({...filters, days: e.target.value})
            }}
          >
            <option value="1">Today (UTC)</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </Select>
        </Field>
      </div>
      <SegmentedControl
        label="Sort stacks"
        value={filters.order}
        onChange={(order) => {
          setFilters({...filters, order})
        }}
        options={[
          {value: 'frequent', label: 'Most frequent'},
          {value: 'recent', label: 'Most recent'},
        ]}
      />
      <div className="mt-4 space-y-3">
        {!groups
          ? 'Loading…'
          : groups === 'failed'
            ? 'Could not load diagnostics.'
            : Array.isEmptyReadonlyArray(groups)
              ? 'No matching reports.'
              : Array.map(
                  groups,
                  ({
                    stack,
                    platform,
                    version,
                    occurrences,
                    locations,
                    lastDay,
                  }) => (
                    <details
                      key={JSON.stringify([platform, version, stack])}
                      className="rounded-2xl border border-line bg-surface p-4"
                    >
                      <summary className="cursor-pointer break-words">
                        <strong>
                          {occurrences} ×{' '}
                          {
                            {
                              native: 'Native crash',
                              javascript: 'JavaScript crash',
                              handled: 'Handled error',
                            }[stack.kind]
                          }{' '}
                          · {platform === 'IOS' ? 'iOS' : 'Android'} {version}
                        </strong>
                        <span className="ml-3 text-sm text-ink-subtle">
                          Last seen {lastDay}
                        </span>
                        <div className="mt-2 break-all font-mono text-sm">
                          {locations?.[0] ?? stack.frames[0]}
                        </div>
                      </summary>
                      <pre className="mt-4 overflow-auto rounded-lg bg-black p-4 text-xs leading-6 text-white">
                        {(locations ?? stack.frames).join('\n')}
                      </pre>
                    </details>
                  )
                )}
      </div>
    </BackofficeLayout>
  )
}
