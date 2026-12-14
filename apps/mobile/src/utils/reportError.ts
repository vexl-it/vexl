import {
  initReportError,
  type LogLvl,
  type ReportErrorFunction,
} from '@vexl-next/resources-utils/src/reportErrorFromResourcesUtils'
import {Effect} from 'effect'

export type {LogLvl}

// The app installs a listener only while non-crash prompts are enabled.
// Never forward extras, error messages, causes or names.
let listener: ((severity: LogLvl, error: Error) => void) | undefined
export function onReportedError(next: typeof listener): void {
  listener = next
}

const reportError: ReportErrorFunction = (severity, error) => {
  listener?.(severity, error)
}
export default reportError

export const reportErrorE = (
  severity: LogLvl,
  error: Error,
  _extra?: Record<string, unknown>
): Effect.Effect<void> =>
  Effect.sync(() => {
    reportError(severity, error)
  })

export const ignoreReportErrors =
  (severity: LogLvl, message: string) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(
      Effect.tapError((e) =>
        reportErrorE(severity, e instanceof Error ? e : new Error(message))
      ),
      Effect.ignore
    )

initReportError(reportError)
