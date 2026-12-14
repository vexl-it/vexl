import {type DiagnosticReport} from '@vexl-next/rest-api/src/services/metrics/diagnostics'
import {
  Button,
  ChevronLeft,
  Dialog,
  NavigationBar,
  Screen,
  Typography,
  YStack,
} from '@vexl-next/ui'
import {Effect} from 'effect'
import {Directory, File, Paths} from 'expo-file-system'
import {shareAsync} from 'expo-sharing'
import {useAtom, useAtomValue, useSetAtom} from 'jotai'
import React, {useEffect, useRef, useState} from 'react'
import {Modal, Platform, ScrollView, useWindowDimensions} from 'react-native'
import {
  markCrashPresented,
  pendingReportAtom,
} from '../utils/diagnostics/capture'
import {
  askAboutErrorsAtom,
  offerErrorAtom,
  sendReportAtom,
} from '../utils/diagnostics/prompt'
import {useTranslation} from '../utils/localization/I18nProvider'
import {onReportedError} from '../utils/reportError'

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

function Review({
  report,
  close,
}: {
  report: DiagnosticReport
  close: () => void
}): React.ReactElement {
  const {t} = useTranslation()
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
      const folder = new Directory(Paths.cache, `vexl-export-${Date.now()}`)
      folder.create()
      const file = new File(folder, 'vexl-report.json')
      try {
        file.write(json)
        await shareAsync(file.uri, {
          mimeType: 'application/json',
          UTI: 'public.json',
        })
        setStatus('ready')
      } finally {
        // Android can dismiss the chooser before the receiving app opens the URI.
        const remove = (): void => {
          try {
            if (folder.exists) folder.delete()
          } catch {}
        }
        if (Platform.OS === 'android') setTimeout(remove, 60000)
        else remove()
      }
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
    <YStack gap="$2">
      {(status === 'failed' || status === 'exportFailed') && (
        <Typography variant="paragraphDemibold" color="$foregroundPrimary">
          {t(
            status === 'failed'
              ? 'diagnostics.failed'
              : 'diagnostics.exportFailed'
          )}
        </Typography>
      )}
      <Button
        size="large"
        variant="primary"
        disabled={disabled}
        onPress={submit}
      >
        {t('diagnostics.send')}
      </Button>
      <Button
        size="large"
        variant="secondary"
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
        <YStack gap="$3">
          <Typography variant="heading3" color="$foregroundPrimary">
            {t(
              report.stack.kind === 'handled'
                ? 'diagnostics.error'
                : 'diagnostics.crash'
            )}
          </Typography>
          <Typography variant="paragraph" color="$foregroundSecondary">
            {t('diagnostics.description')}
          </Typography>
          {report.prefix !== undefined && (
            <Typography variant="paragraph" color="$foregroundSecondary">
              {t('diagnostics.callingCode', {prefix: report.prefix})}
            </Typography>
          )}
          <Button
            size="medium"
            variant="secondary"
            disabled={disabled}
            onPress={() => {
              setPreview(true)
            }}
          >
            {t('diagnostics.preview')}
          </Button>
        </YStack>
      </ScrollView>
      <Modal
        visible={preview}
        presentationStyle="fullScreen"
        animationType="slide"
        onRequestClose={back}
      >
        <Screen
          navigationBar={
            <NavigationBar
              style="back"
              title={t('diagnostics.title')}
              leftAction={{icon: ChevronLeft, onPress: back}}
            />
          }
          scrollable
          footerAvoidsKeyboard={false}
          footer={
            <YStack gap="$2">
              <Button
                size="medium"
                variant="secondary"
                disabled={disabled}
                onPress={() => {
                  void exportReport()
                }}
              >
                {t('diagnostics.export')}
              </Button>
              {actions}
            </YStack>
          }
        >
          <YStack
            p="$4"
            borderRadius="$4"
            backgroundColor="$backgroundSecondary"
          >
            <Typography
              userSelect="text"
              variant="paragraphSmall"
              color="$foregroundPrimary"
            >
              {json}
            </Typography>
          </YStack>
        </Screen>
      </Modal>
    </Dialog>
  )
}
