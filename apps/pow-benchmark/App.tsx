import {requireNativeModule} from 'expo'
import {isDevice, modelName, osVersion} from 'expo-device'
import {useKeepAwake} from 'expo-keep-awake'
import {useEffect, useRef, useState} from 'react'
import {
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context'
import {
  benchmark,
  hashesPerSecond,
  report,
  type Progress,
  type Result,
  type Search,
} from './benchmark'

const worker = requireNativeModule<{search: Search}>('PowBenchmark')
const device = [
  isDevice ? (modelName ?? 'Phone') : 'Simulator',
  `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${osVersion ?? ''}`,
  __DEV__ ? 'Debug' : 'Release',
].join(' · ')

function formatRate(rate: number): string {
  return rate.toLocaleString('en-US')
}

function Action({
  label,
  onPress,
  primary,
}: {
  label: string
  onPress: () => void
  primary?: boolean
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({pressed}) => [
        styles.button,
        primary && styles.primary,
        pressed && {opacity: 0.65},
      ]}
    >
      <Text style={[styles.label, primary && {color: '#131612'}]}>{label}</Text>
    </Pressable>
  )
}

function Timer({
  elapsed,
  duration,
}: {
  elapsed: number
  duration: number
}): React.JSX.Element {
  useKeepAwake()
  return (
    <>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {width: `${Math.min(100, (elapsed / duration) * 100)}%`},
          ]}
        />
      </View>
      <Text style={styles.note}>
        {Math.max(0, Math.ceil((duration - elapsed) / 1000))} s remaining · Keep
        the app open
      </Text>
    </>
  )
}

function Results({result}: {result: Result}): React.JSX.Element {
  const summary = report(result)
  const ms = (value: number | undefined): string => {
    return value === undefined ? '—' : `${Math.round(value)} ms`
  }
  return (
    <>
      <Text style={styles.note}>
        Median {ms(summary.medianMs)} · p95 {ms(summary.p95Ms)}
      </Text>
      <Text style={styles.note}>
        First half → second half{'\n'}
        {formatRate(result.firstHalfRate)} → {formatRate(result.secondHalfRate)}{' '}
        H/s
      </Text>
      <Text style={styles.note}>
        Estimated mean at 24 bits ·{' '}
        {(2 ** 24 / summary.hashesPerSecond).toFixed(1)} s
      </Text>
      <Action
        label="Share results"
        primary
        onPress={() => {
          void Share.share({
            message: JSON.stringify({device, ...summary}),
          })
        }}
      />
    </>
  )
}

export default function App(): React.JSX.Element {
  const controller = useRef<AbortController | null>(null)
  const [duration, setDuration] = useState(0)
  const [progress, setProgress] = useState<Progress>()
  const [result, setResult] = useState<Result>()
  const [message, setMessage] = useState('')
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') controller.current?.abort()
    })
    return () => {
      subscription.remove()
      controller.current?.abort()
    }
  }, [])
  async function run(durationMs: number): Promise<void> {
    if (controller.current) return
    const active = new AbortController()
    controller.current = active
    setMessage('')
    setResult(undefined)
    setProgress(undefined)
    setDuration(durationMs)
    try {
      const data = await benchmark({
        search: (challenge, start, count) =>
          worker.search(challenge, start, count),
        durationMs,
        signal: active.signal,
        progress: setProgress,
      })
      setResult(data)
      if (!data) setMessage('Run interrupted. Start again when ready.')
    } catch {
      setMessage('Benchmark failed. Check the native build and try again.')
    } finally {
      setProgress(undefined)
      if (controller.current === active) controller.current = null
      setDuration(0)
    }
  }
  const current = result ?? progress
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar barStyle="light-content" />
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.eyebrow}>VEXL / PROOF OF WORK</Text>
          <Text style={styles.title}>Phone benchmark</Text>
          <Text style={styles.note}>{device}</Text>
          <View style={styles.panel}>
            <Text style={styles.note}>SHA-256 · 18 zero bits · 1 worker</Text>
            <Text style={styles.rate}>
              {current ? formatRate(hashesPerSecond(current)) : '—'}{' '}
              <Text style={styles.label}>H/s</Text>
            </Text>
            <Text style={styles.label}>
              {current?.proofs ?? 0} verified proofs in{' '}
              {((current?.elapsedMs ?? 0) / 1000).toFixed(1)} s
            </Text>
            {duration > 0 ? (
              <Timer elapsed={progress?.elapsedMs ?? 0} duration={duration} />
            ) : null}
            {result ? <Results result={result} /> : null}
          </View>
          {message ? <Text style={styles.note}>{message}</Text> : null}
          {duration > 0 ? (
            <Action
              label="Stop run"
              onPress={() => controller.current?.abort()}
            />
          ) : (
            <>
              <Action
                label="Quick run · 10 s"
                primary={!result}
                onPress={() => {
                  void run(10000)
                }}
              />
              <Action
                label="Stress test · 60 s"
                onPress={() => {
                  void run(60000)
                }}
              />
            </>
          )}
          <Text style={styles.note}>
            The stress test may warm your phone. Results stay in memory until
            you start another run or close the app. Share them manually to
            compare phones.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#101210'},
  content: {padding: 22, gap: 14},
  eyebrow: {
    color: '#c7f88c',
    fontWeight: '700',
    letterSpacing: 2,
    fontSize: 12,
  },
  title: {fontSize: 32, fontWeight: '700', color: '#fff'},
  note: {color: '#c3c8bf', fontSize: 15, lineHeight: 22},
  panel: {
    gap: 14,
    backgroundColor: '#20241f',
    borderRadius: 22,
    padding: 20,
    marginVertical: 8,
  },
  rate: {
    color: '#c7f88c',
    fontSize: 42,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  label: {color: '#fff', fontSize: 17, fontWeight: '600'},
  track: {backgroundColor: '#40463e', height: 6, borderRadius: 3},
  fill: {backgroundColor: '#c7f88c', height: 6, borderRadius: 3},
  button: {
    backgroundColor: '#30352f',
    padding: 17,
    borderRadius: 16,
    alignItems: 'center',
  },
  primary: {backgroundColor: '#c7f88c'},
})
