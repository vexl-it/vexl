import {
  DiagnosticReport,
  DiagnosticStack,
  decodeReport,
} from '@vexl-next/rest-api/src/services/metrics/diagnostics'
import {Array, Option, Schema} from 'effect'
import {requireOptionalNativeModule} from 'expo'
import * as Device from 'expo-device'
import {atom, getDefaultStore} from 'jotai'
import {platform, version} from '../environment'
import {storage} from '../mmkv/effectMmkv'
import {jsStack, positions} from './stack'

interface Exception {
  isFatal: boolean
  stack: ReadonlyArray<{lineNumber?: number; column?: number; file?: string}>
}
declare global {
  var RN$registerExceptionListener:
    | undefined
    | ((fn: (error: Exception) => void) => void)
  var RN$useAlwaysAvailableJSErrorHandling: boolean | undefined
}

const key = 'pendingDiagnostic'
export const pendingReportAtom = atom<DiagnosticReport | null>(null)

export const buildReport = (
  stack: DiagnosticStack,
  prefix?: number
): Option.Option<DiagnosticReport> =>
  decodeReport({
    diagnostic: 1,
    platform,
    version,
    prefix,
    stack,
    os: Option.getOrUndefined(
      Schema.decodeUnknownOption(DiagnosticReport.fields.os.from)(
        Device.osVersion
      )
    ),
    model: Option.getOrUndefined(
      Schema.decodeUnknownOption(DiagnosticReport.fields.model.from)(
        Device.modelId ?? Device.modelName
      )
    ),
  })

function saveCrash(frames: () => readonly string[]): void {
  try {
    const report = Option.flatMap(
      jsStack('javascript', 'fatal', frames()),
      (stack) => buildReport(stack)
    )
    if (Option.isSome(report)) storage.setJSON(key)(report.value)
  } catch {
    // Let the original crash handler finish even if storage is unavailable.
  }
}

function readCrash(): Option.Option<DiagnosticReport> {
  const saved = storage._storage.getString(key)
  if (!saved) return Option.none()
  return Schema.decodeUnknownOption(Schema.parseJson(DiagnosticReport))(saved)
}

// A headless background launch can read the crash before a screen mounts.
export function markCrashPresented(): void {
  storage._storage.remove(key)
}

export function startDiagnostics(): void {
  const native = requireOptionalNativeModule<{
    takeCrash: () => Promise<string[]>
  }>('VexlDiagnostics')
  const previous = readCrash()
  if (
    globalThis.RN$useAlwaysAvailableJSErrorHandling &&
    globalThis.RN$registerExceptionListener
  ) {
    globalThis.RN$registerExceptionListener((e) => {
      if (e.isFatal)
        saveCrash(() =>
          Array.filterMap(e.stack, ({lineNumber, column, file}) =>
            lineNumber &&
            column !== undefined &&
            column !== null &&
            file !== 'InternalBytecode.js'
              ? Option.some(`js:${lineNumber}:${column}`)
              : Option.none()
          )
        )
    })
  } else if (typeof ErrorUtils !== 'undefined') {
    const original = ErrorUtils.getGlobalHandler()
    ErrorUtils.setGlobalHandler((error: Error, fatal?: boolean) => {
      if (fatal) saveCrash(() => positions(error.stack))
      original(error, fatal)
    })
  }
  const store = getDefaultStore()
  if (Option.isSome(previous)) store.set(pendingReportAtom, previous.value)
  void native
    ?.takeCrash()
    .then((frames) => {
      if (Option.isSome(previous)) return
      const stack = Schema.decodeUnknownOption(DiagnosticStack)({
        kind: 'native',
        frames: Array.take(frames, 20),
      })
      Option.map(
        Option.flatMap(stack, (value) => buildReport(value)),
        (report) => {
          storage.setJSON(key)(report)
          store.set(pendingReportAtom, report)
        }
      )
    })
    .catch(() => {})
}
