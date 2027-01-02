import {Array} from 'effect'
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
import {altcha} from './altcha'
import {
  attemptsPerSecond,
  benchmark,
  report,
  sha256Workload,
  type Progress,
  type Result,
  type Search,
} from './benchmark'

const worker = requireNativeModule<{search: Search}>('PowBenchmark')
const sha = sha256Workload((challenge, start, count) =>
  worker.search(challenge, start, count)
)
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
  selected,
}: {
  label: string
  onPress: () => void
  primary?: boolean
  selected?: boolean
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole={selected === undefined ? 'button' : 'tab'}
      accessibilityState={{selected}}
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
  const isSha = result.benchmark === sha.id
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
        {isSha ? 'H/s' : 'attempts/s'}
      </Text>
      {isSha ? (
        <Text style={styles.note}>
          Estimated mean at 24 bits ·{' '}
          {(2 ** 24 / attemptsPerSecond(result)).toFixed(1)} s
        </Text>
      ) : null}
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
  const [workload, setWorkload] = useState(sha)
  const [results, setResults] = useState<
    Partial<Record<Result['benchmark'], Result>>
  >({})
  const [message, setMessage] = useState('')
  const result = results[workload.id]
  const isSha = workload === sha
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
    setResults((previous) => ({...previous, [workload.id]: undefined}))
    setProgress(undefined)
    setDuration(durationMs)
    try {
      const data = await benchmark({
        workload,
        durationMs,
        signal: active.signal,
        progress: setProgress,
      })
      setResults((previous) => ({...previous, [workload.id]: data}))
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
          {duration === 0 ? (
            <View style={styles.modes} accessibilityRole="tablist">
              {Array.map([sha, altcha], (mode) => {
                const latest = results[mode.id]
                const median = latest && report(latest).medianMs
                const name = mode === sha ? 'Vexl SHA-256' : 'ALTCHA v2'
                return (
                  <Action
                    key={mode.id}
                    label={
                      median === undefined
                        ? name
                        : `${name}\n${Math.round(median)} ms median`
                    }
                    selected={mode === workload}
                    primary={mode === workload}
                    onPress={() => {
                      setMessage('')
                      setWorkload(mode)
                    }}
                  />
                )
              })}
            </View>
          ) : null}
          <View style={styles.panel}>
            <Text style={styles.note}>
              {isSha
                ? 'Vexl · SHA-256 · 18 zero bits'
                : 'ALTCHA v2 · PBKDF2/SHA-256 · 5,000 iterations · 00 prefix'}
            </Text>
            <Text style={styles.rate}>
              {current ? formatRate(attemptsPerSecond(current)) : '—'}{' '}
              <Text style={styles.label}>{isSha ? 'H/s' : 'attempts/s'}</Text>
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
            Compare solve times across modes. One ALTCHA attempt performs 5,000
            PBKDF2 iterations. Each mode keeps its latest result until you rerun
            it or close the app. The stress test may warm your phone.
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
  modes: {flexDirection: 'row', gap: 10},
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
  label: {color: '#fff', fontSize: 17, fontWeight: '600', textAlign: 'center'},
  track: {backgroundColor: '#40463e', height: 6, borderRadius: 3},
  fill: {backgroundColor: '#c7f88c', height: 6, borderRadius: 3},
  button: {
    flexGrow: 1,
    flexShrink: 1,
    justifyContent: 'center',
    backgroundColor: '#30352f',
    padding: 17,
    borderRadius: 16,
    alignItems: 'center',
  },
  primary: {backgroundColor: '#c7f88c'},
})
