import CommonCrypto
import ExpoModulesCore

public final class PowBenchmarkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PowBenchmark")

    AsyncFunction("search") { (challenge: Int, start: Int, count: Int) -> Int in
      var input = [UInt32](repeating: 0, count: 8)
      var digest = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
      input[6] = UInt32(challenge).bigEndian
      for nonce in start..<(start + count) {
        input[7] = UInt32(nonce).bigEndian
        CC_SHA256(input, 32, &digest)
        if digest[0] == 0 && digest[1] == 0 && digest[2] < 64 {
          return nonce
        }
      }
      return -1
    }
  }
}
