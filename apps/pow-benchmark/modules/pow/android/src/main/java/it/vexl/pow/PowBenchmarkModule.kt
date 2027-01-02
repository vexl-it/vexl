package it.vexl.pow

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.nio.ByteBuffer
import java.security.MessageDigest

class PowBenchmarkModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PowBenchmark")

    AsyncFunction("search") { challenge: Int, start: Int, count: Int ->
      val input = ByteBuffer.allocate(32).putInt(24, challenge)
      val sha = MessageDigest.getInstance("SHA-256")
      val digest = ByteArray(32)
      for (nonce in start until start + count) {
        input.putInt(28, nonce)
        sha.update(input.array())
        sha.digest(digest, 0, digest.size)
        if (digest[0].toInt() == 0 && digest[1].toInt() == 0 && digest[2].toInt() in 0..63) {
          return@AsyncFunction nonce
        }
      }
      -1
    }
  }
}
