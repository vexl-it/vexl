import {type DiagnosticReport} from '@vexl-next/rest-api/src/services/metrics/diagnostics'
import {
  Button,
  ChevronLeft,
  ChevronRight,
  Dialog,
  DocumentsFiles,
  InfoBox,
  Loader,
  Lock,
  NavigationBar,
  Screen,
  Share,
  Typography,
  XStack,
  YStack,
} from '@vexl-next/ui'
import {Effect} from 'effect'
import {useAtom, useAtomValue, useSetAtom} from 'jotai'
import React, {useEffect, useRef, useState} from 'react'
import {Modal, ScrollView, useWindowDimensions} from 'react-native'
import {useTheme} from 'tamagui'
import {
  markCrashPresented,
  pendingReportAtom,
} from '../utils/diagnostics/capture'
import {
  askAboutErrorsAtom,
  offerErrorAtom,
  sendReportAtom,
} from '../utils/diagnostics/prompt'
import {shareReportFile} from '../utils/diagnostics/shareReportFile'
import {useTranslation} from '../utils/localization/I18nProvider'
import {onReportedError} from '../utils/reportError'
import DiagnosticReportPreview, {platformName} from './DiagnosticReportPreview'

export default function DiagnosticDialog(): React.ReactElement | null {
  const ask = useAtomValue(askAboutErrorsAtom)
  const offer = useSetAtom(offerErrorAtom)
  const [report, setReport] = useAtom(pendingReportAtom)
  useEffect(() => {
    if (!ask) return
    onReportedError(offer)
    return () => {
      onReportedError(undefined)
    }
  }, [ask, offer])
  useEffect(() => {
    if (report && report.stack.kind !== 'handled') markCrashPresented()
  }, [report])
  if (!report) return null
  return (
    <Review
      report={report}
      close={() => {
        setReport(null)
      }}
    />
  )
}

function LoaderIcon(): React.ReactElement {
  return <Loader size="small" />
}

function Review({
  report,
  close,
}: {
  report: DiagnosticReport
  close: () => void
}): React.ReactElement {
  const {t} = useTranslation()
  const theme = useTheme()
  const {height} = useWindowDimensions()
  const [preview, setPreview] = useState(false)
  const [status, setStatus] = useState<
    'ready' | 'sending' | 'failed' | 'exporting' | 'exportFailed'
  >('ready')
  const send = useSetAtom(sendReportAtom)
  const busy = useRef(false)
  const submit = (): void => {
    if (busy.current) return
    busy.current = true
    setStatus('sending')
    void Effect.runPromise(Effect.suspend(() => send(report)))
      .catch(() => false)
      .then((ok) => {
        if (ok) close()
        else {
          busy.current = false
          setStatus('failed')
        }
      })
  }
  const json = JSON.stringify(report, null, 2)
  const finishExport = (): void => {
    busy.current = false
  }
  const exportReport = async (): Promise<void> => {
    if (busy.current) return
    busy.current = true
    setStatus('exporting')
    try {
      await shareReportFile(json)
      setStatus('ready')
    } catch {
      setStatus('exportFailed')
    } finally {
      finishExport()
    }
  }
  const disabled = status === 'sending' || status === 'exporting'
  const back = (): void => {
    if (!busy.current) {
      setStatus('ready')
      setPreview(false)
    }
  }
  const actions = (
    <YStack gap="$3">
      {(status === 'failed' || status === 'exportFailed') && (
        <InfoBox variant="pink" textMt="$0" role="alert">
          {t(
            status === 'failed'
              ? 'diagnostics.failed'
              : 'diagnostics.exportFailed'
          )}
        </InfoBox>
      )}
      <Button
        size="large"
        variant="primary"
        disabled={disabled}
        icon={status === 'sending' ? LoaderIcon : undefined}
        onPress={submit}
      >
        {t(status === 'failed' ? 'common.tryAgain' : 'diagnostics.send')}
      </Button>
      <Button
        size="large"
        variant="secondary"
        backgroundColor="$backgroundTertiary"
        disabled={disabled}
        onPress={close}
      >
        {t('diagnostics.discard')}
      </Button>
    </YStack>
  )
  return (
    <Dialog
      visible
      onClose={() => {
        if (!busy.current) close()
      }}
      footer={<YStack flex={1}>{actions}</YStack>}
    >
      <ScrollView style={{maxHeight: height * 0.46}}>
        <YStack gap="$5">
          <YStack gap="$3">
            <Typography variant="heading3" color="$foregroundPrimary">
              {t(
                report.stack.kind === 'handled'
                  ? 'diagnostics.error'
                  : 'diagnostics.crash'
              )}
            </Typography>
            <Typography variant="paragraphSmall" color="$foregroundSecondary">
              {t('diagnostics.description')}
            </Typography>
          </YStack>
          <XStack
            role="button"
            disabled={disabled}
            onPress={() => {
              setPreview(true)
            }}
            pressStyle={{opacity: 0.7}}
            backgroundColor="$backgroundPrimary"
            ai="center"
            gap="$4"
            borderRadius="$4"
            p="$4"
          >
            <YStack
              backgroundColor="$accentYellowSecondary"
              p="$3"
              borderRadius="$3"
            >
              <DocumentsFiles
                size={24}
                color={theme.accentHighlightPrimary.get()}
              />
            </YStack>
            <YStack flex={1} gap="$2">
              <Typography
                variant="paragraphDemibold"
                color="$foregroundPrimary"
              >
                {t('diagnostics.preview')}
              </Typography>
              <Typography variant="description" color="$foregroundSecondary">
                Vexl {report.version} · {platformName(report.platform)}{' '}
                {report.os}
              </Typography>
              {report.prefix !== undefined && (
                <Typography variant="description" color="$foregroundSecondary">
                  {t('diagnostics.callingCode', {prefix: report.prefix})}
                </Typography>
              )}
            </YStack>
            <ChevronRight size={20} color={theme.foregroundSecondary.get()} />
          </XStack>
          <XStack ai="center" jc="center" gap="$2">
            <Lock size={18} color={theme.foregroundSecondary.get()} />
            <Typography
              flexShrink={1}
              variant="description"
              color="$foregroundSecondary"
            >
              {t('diagnostics.privacy')}
            </Typography>
          </XStack>
        </YStack>
      </ScrollView>
      <Modal
        visible={preview}
        presentationStyle="fullScreen"
        animationType="slide"
        onRequestClose={back}
      >
        <Screen
          safeAreasBackgroundColor="$backgroundPrimary"
          navigationBar={
            <NavigationBar
              style="back"
              title={t('diagnostics.title')}
              leftAction={{
                icon: ChevronLeft,
                onPress: back,
                disabled,
                accessibilityLabel: t('common.back'),
              }}
              rightActions={[
                {
                  icon: Share,
                  accessibilityLabel: t('diagnostics.export'),
                  disabled,
                  onPress: () => {
                    void exportReport()
                  },
                },
              ]}
            />
          }
          scrollable
          footerAvoidsKeyboard={false}
          footer={actions}
        >
          <DiagnosticReportPreview report={report} json={json} />
        </Screen>
      </Modal>
    </Dialog>
  )
}
