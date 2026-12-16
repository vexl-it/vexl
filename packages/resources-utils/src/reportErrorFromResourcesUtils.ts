export type LogLvl = 'info' | 'warn' | 'error' | 'fatal'

export type ReportErrorFunction = (
  lvl: LogLvl,
  error: Error,
  extra?: Record<string, unknown>
) => void

let reportErrorFunction: ReportErrorFunction = () => undefined

const reportErrorFromResourcesUtils: ReportErrorFunction = (...args) => {
  reportErrorFunction(...args)
}

export default reportErrorFromResourcesUtils

export const initReportError = (reportError: ReportErrorFunction): void => {
  reportErrorFunction = reportError
}
