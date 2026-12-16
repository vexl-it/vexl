import {
  initReportError,
  type LogLvl,
  type ReportErrorFunction,
} from '@vexl-next/resources-utils/src/reportErrorFromResourcesUtils'
import {Effect} from 'effect'

export type {LogLvl}

const reportError: ReportErrorFunction = () => undefined

export default reportError

export const reportErrorE = (
  ..._args: Parameters<ReportErrorFunction>
): Effect.Effect<void> => Effect.void

export const ignoreReportErrors = (
  _lvl: LogLvl,
  _message: string
): typeof Effect.ignore => Effect.ignore

initReportError(reportError)
