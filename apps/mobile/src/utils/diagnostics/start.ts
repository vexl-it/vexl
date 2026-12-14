import {startDiagnostics} from './capture'

try {
  startDiagnostics()
} catch {
  // Diagnostics must never prevent startup.
}
