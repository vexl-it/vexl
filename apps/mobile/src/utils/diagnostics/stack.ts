import {
  DiagnosticStack,
  JsFrame,
} from '@vexl-next/rest-api/src/services/metrics/diagnostics'
import {Array, Option, Schema} from 'effect'

declare global {
  var vexlBundleDebugId: string | undefined
}

export const jsStack = (
  kind: 'handled' | 'javascript',
  severity: 'info' | 'warn' | 'error' | 'fatal',
  frames: readonly string[]
): Option.Option<DiagnosticStack> =>
  Schema.decodeUnknownOption(DiagnosticStack)({
    kind,
    severity,
    frames: Array.take(Array.filter(frames, Schema.is(JsFrame)), 20),
    bundle: globalThis.vexlBundleDebugId?.replace(/^vexl-symbols-/, ''),
  })

// Keep only positions. Hermes virtual offsets already use zero-based columns.
export const positions = (stack?: string): string[] =>
  Array.filterMap(stack?.split('\n').slice(1) ?? [], (line) => {
    const match = /^\s+at .+? \((address at )?(.+):(\d{1,7}):(\d{1,9})\)$/.exec(
      line
    )
    if (!match || match[2] === 'InternalBytecode.js') return Option.none()
    return Option.some(
      `js:${match[3]}:${Number(match[4]) - (match[1] ? 0 : 1)}`
    )
  })
