import CrashReporter
import ExpoModulesCore

// Consume PLCrashReporter's local file before installing the next handler.
// Only binary UUIDs and relative instruction offsets cross the JS bridge.
private var pendingFrames: [String] = []
private let reporter = PLCrashReporter(configuration: PLCrashReporterConfig(
  signalHandlerType: .BSD, symbolicationStrategy: []
))

public final class DiagnosticsSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    guard let reporter else { return true }
    if reporter.hasPendingCrashReport() {
      let data = reporter.loadPendingCrashReportData()
      reporter.purgePendingCrashReport()
      if let data, let report = try? PLCrashReport(data: data) {
        pendingFrames = frames(from: report)
      }
    }
    reporter.enable()
    return true
  }
}

private func frames(from report: PLCrashReport) -> [String] {
  let threads = report.threads as? [PLCrashReportThreadInfo]
  let crashed = threads?.first(where: { $0.crashed })
  let raw = report.exceptionInfo?.stackFrames ?? crashed?.stackFrames
  guard let stack = raw as? [PLCrashReportStackFrameInfo] else { return [] }
  return stack.compactMap { frame -> String? in
    let address = frame.instructionPointer
    guard let image = report.image(forAddress: address),
          let uuid = image.imageUUID, address >= image.imageBaseAddress else { return nil }
    return uuid.lowercased().replacingOccurrences(of: "-", with: "") + ":" +
      String(address - image.imageBaseAddress, radix: 16)
  }.prefix(24).map { $0 }
}

public final class VexlDiagnosticsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VexlDiagnostics")
    AsyncFunction("takeCrash") { () -> [String] in
      defer { pendingFrames = [] }
      return pendingFrames
    }
  }
}
