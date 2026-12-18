import {OHTTP_RESPONSE_CONTENT_TYPE} from '@vexl-next/rest-api/src/services/metrics/contracts'
import {
  decodeReport,
  type DiagnosticReport,
} from '@vexl-next/rest-api/src/services/metrics/diagnostics'
import {Effect, Option} from 'effect'
import {atom, getDefaultStore, type SetStateAction} from 'jotai'
import {sessionCountryPrefixAtom} from '../../api'
import {postToRelay} from '../analytics/relay'
import {
  diagnosticRelayAtom,
  recoverDiagnosticRelayAtom,
} from '../analytics/relayConfig'
import getValueFromSetStateActionOfAtom from '../atomUtils/getValueFromSetStateActionOfAtom'
import {preferencesAtom} from '../preferences'
import {type LogLvl, onReportedError} from '../reportError'
import {buildReport, pendingReportAtom} from './capture'
import {jsStack, positions} from './stack'

export const askAboutErrorsAtom = atom(
  (get) => get(preferencesAtom).askAboutErrors ?? false,
  (get, set, update: SetStateAction<boolean>) => {
    const askAboutErrors = getValueFromSetStateActionOfAtom(update)(() =>
      get(askAboutErrorsAtom)
    )
    set(preferencesAtom, (current) => ({...current, askAboutErrors}))
    preferencesAtom.flushNow()
    if (!askAboutErrors && get(pendingReportAtom)?.stack.kind === 'handled')
      set(pendingReportAtom, null)
  }
)

const promptedAtom = atom(false)
const offerErrorAtom = atom(
  null,
  (get, set, severity: LogLvl, error: Error) => {
    try {
      if (
        !get(askAboutErrorsAtom) ||
        get(promptedAtom) ||
        get(pendingReportAtom)
      )
        return
      const stack = jsStack('handled', severity, positions(error.stack))
      if (Option.isNone(stack)) return
      const report = buildReport(
        stack.value,
        Option.getOrUndefined(get(sessionCountryPrefixAtom))
      )
      if (Option.isNone(report)) return
      set(promptedAtom, true)
      set(pendingReportAtom, report.value)
    } catch {
      // Reporting must not change the error path.
    }
  }
)

// Register before session restoration, including launches that end in recovery.
export function startErrorPrompts(store = getDefaultStore()): void {
  onReportedError((severity, error) => {
    store.set(offerErrorAtom, severity, error)
  })
}

export const sendReportAtom = atom(
  null,
  (get, set, report: DiagnosticReport): Effect.Effect<boolean> => {
    if (
      get(pendingReportAtom) !== report ||
      Option.isNone(decodeReport(report))
    )
      return Effect.succeed(false)
    const json = new TextEncoder().encode(JSON.stringify(report))
    const padded = new Uint8Array(4096).fill(32)
    if (json.length > padded.length) return Effect.succeed(false)
    padded.set(json)
    const relay = get(diagnosticRelayAtom)
    const recover = (): Effect.Effect<false> =>
      set(recoverDiagnosticRelayAtom).pipe(Effect.as(false))
    if (Option.isNone(relay)) return recover()
    return postToRelay(relay.value, padded).pipe(
      Effect.flatMap((response) => {
        // A portal or misconfigured proxy can return an HTML success page.
        const type = response.headers.get('content-type')?.split(';')[0]
        return response.status === 200 &&
          type?.trim().toLowerCase() === OHTTP_RESPONSE_CONTENT_TYPE
          ? Effect.succeed(true)
          : recover()
      }),
      Effect.catchAll(recover)
    )
  }
)
