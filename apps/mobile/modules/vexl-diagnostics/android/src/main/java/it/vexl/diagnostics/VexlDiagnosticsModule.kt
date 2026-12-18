package it.vexl.diagnostics

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import com.google.protobuf.CodedInputStream
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class VexlDiagnosticsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("VexlDiagnostics")
    OnCreate {
      appContext.reactContext?.applicationContext?.let { install(it) }
    }
    AsyncFunction("takeCrash") {
      val context = appContext.reactContext?.applicationContext
      if (context == null) emptyList() else takeCrash(context)
    }
  }

  companion object {
    private var installed = false
    private fun pending(context: Context) = File(context.noBackupFilesDir, "pending-stack")

    @Synchronized private fun install(context: Context) {
      if (installed) return
      val previous = Thread.getDefaultUncaughtExceptionHandler() ?: return
      Thread.setDefaultUncaughtExceptionHandler { thread, error ->
        try {
          // No throwable messages, filenames, thread names or arguments.
          val frames = error.stackTrace.take(20).map {
            "jvm:${it.className}.${it.methodName}:${it.lineNumber.coerceAtLeast(0)}"
          }.filter { it.length <= 160 }
          pending(context).writeText(frames.joinToString("\n"))
        } catch (_: Exception) {
          // Storage failure must not replace the original crash.
        } finally {
          previous.uncaughtException(thread, error)
        }
      }
      installed = true
    }

    private fun takeCrash(context: Context): List<String> {
      val file = pending(context)
      val jvm = if (file.exists()) try { file.readLines() } finally { file.delete() } else emptyList()
      if (Build.VERSION.SDK_INT < 31) return jvm
      val lastCheck = File(context.noBackupFilesDir, "last-exit-check")
      val since = lastCheck.lastModified()
      lastCheck.writeText("")
      if (jvm.isNotEmpty() || since == 0L) return jvm
      val manager = context.getSystemService(ActivityManager::class.java)
      val exit = manager.getHistoricalProcessExitReasons(null, 0, 5).firstOrNull {
        it.processName == context.packageName && it.timestamp > since &&
          it.reason == ApplicationExitInfo.REASON_CRASH_NATIVE
      } ?: return emptyList()
      return exit.traceInputStream?.use { tombstoneFrames(CodedInputStream.newInstance(it)) }
        ?: emptyList()
    }
  }
}

// Read only tid, threads[tid].current_backtrace and the binary build ID / relative PC.
// https://android.googlesource.com/platform/system/core/+/main/debuggerd/proto/tombstone.proto
private fun CodedInputStream.fields(read: (Int) -> Boolean) {
  while (!isAtEnd) {
    val tag = readTag()
    if (!read(tag) && !skipField(tag)) break
  }
}

private fun CodedInputStream.message(read: (Int) -> Boolean) {
  val limit = pushLimit(readRawVarint32())
  fields(read)
  popLimit(limit)
}

internal fun tombstoneFrames(input: CodedInputStream): List<String> = with(input) {
  setSizeLimit(8 * 1024 * 1024)
  var tid = 0
  val threads = mutableMapOf<Int, List<String>>()
  fields { tag ->
    when (tag) {
      6 * 8 -> tid = readUInt32()
      16 * 8 + 2 -> {
        var key = 0
        val frames = mutableListOf<String>()
        message { entry ->
          when (entry) {
            8 -> key = readUInt32()
            18 -> message { thread ->
              if (thread != 34 || frames.size >= 24) false
              else {
                var pc = 0L
                var id = ""
                message { frame ->
                  when (frame) {
                    8 -> pc = readUInt64()
                    66 -> id = readString().lowercase()
                    else -> return@message false
                  }
                  true
                }
                if (id.isNotEmpty()) frames.add("$id:${pc.toString(16)}")
                true
              }
            }
            else -> return@message false
          }
          true
        }
        threads[key] = frames
      }
      else -> return@fields false
    }
    true
  }
  threads[tid].orEmpty()
}
