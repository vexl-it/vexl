import {
  type DiagnosticReport,
  type DiagnosticStack,
} from '@vexl-next/rest-api/src/services/metrics/diagnostics'
import {
  DetailRow,
  SegmentedPicker,
  Typography,
  XStack,
  YStack,
} from '@vexl-next/ui'
import {Array, Record} from 'effect'
import React, {useState} from 'react'
import {useTranslation} from '../utils/localization/I18nProvider'

export function platformName(platform: DiagnosticReport['platform']): string {
  return platform === 'IOS' ? 'iOS' : 'Android'
}

type KeysOfUnion<T> = T extends unknown ? keyof T : never

type Field =
  | Exclude<keyof DiagnosticReport, 'stack'>
  | Exclude<KeysOfUnion<DiagnosticStack>, 'frames'>

function ReportDetails({
  report,
}: {
  report: DiagnosticReport
}): React.ReactElement {
  const {t} = useTranslation()
  const {stack} = report
  const fields: Record<Field, [string, string | undefined]> = {
    version: [t('diagnostics.version'), report.version],
    platform: [t('diagnostics.platform'), platformName(report.platform)],
    os: [t('diagnostics.os'), report.os],
    model: [t('diagnostics.model'), report.model],
    prefix: [
      t('diagnostics.prefix'),
      report.prefix === undefined ? undefined : `+${report.prefix}`,
    ],
    kind: [t('diagnostics.kind'), stack.kind],
    severity: [
      t('diagnostics.severity'),
      stack.kind === 'native' ? undefined : stack.severity,
    ],
    bundle: [
      t('diagnostics.bundle'),
      stack.kind === 'native' ? undefined : stack.bundle,
    ],
    diagnostic: [t('diagnostics.format'), String(report.diagnostic)],
  }

  return (
    <YStack gap="$5">
      <YStack
        p="$5"
        borderRadius="$5"
        gap="$3"
        backgroundColor="$backgroundSecondary"
      >
        {Array.map(
          Record.toEntries(fields),
          ([key, [label, value]]) =>
            value !== undefined && (
              <DetailRow key={key} label={label} value={value} />
            )
        )}
      </YStack>
      <YStack gap="$3">
        <Typography variant="titlesSmall" color="$foregroundPrimary">
          {t('diagnostics.frames')}
        </Typography>
        <Typography variant="description" color="$foregroundSecondary">
          {t('diagnostics.framesDescription')}
        </Typography>
        <YStack
          gap="$2"
          p="$4"
          borderRadius="$5"
          backgroundColor="$backgroundSecondary"
        >
          {Array.map(stack.frames, (frame, i) => (
            <XStack key={i} gap="$4">
              <Typography
                variant="code"
                color="$foregroundSecondary"
                width="$6"
                textAlign="right"
              >
                {i + 1}
              </Typography>
              <Typography
                variant="code"
                flex={1}
                color="$foregroundPrimary"
                userSelect="text"
              >
                {frame}
              </Typography>
            </XStack>
          ))}
        </YStack>
      </YStack>
    </YStack>
  )
}

export default function DiagnosticReportPreview({
  report,
  json,
}: {
  report: DiagnosticReport
  json: string
}): React.ReactElement {
  const {t} = useTranslation()
  const [view, setView] = useState<'details' | 'json'>('details')
  return (
    <YStack gap="$5">
      <SegmentedPicker
        tabs={[
          {label: t('diagnostics.details'), value: 'details'},
          {label: 'JSON', value: 'json'},
        ]}
        activeTab={view}
        onTabPress={setView}
      />
      {view === 'details' ? (
        <ReportDetails report={report} />
      ) : (
        <YStack p="$5" borderRadius="$5" backgroundColor="$backgroundSecondary">
          <Typography
            variant="code"
            color="$foregroundPrimary"
            userSelect="text"
          >
            {json}
          </Typography>
        </YStack>
      )}
    </YStack>
  )
}
