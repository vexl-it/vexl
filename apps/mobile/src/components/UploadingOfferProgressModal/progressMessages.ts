const MESSAGE_MS = 10_000

export interface ProgressMessage {
  readonly activeIndex: number
  readonly elapsed?: string
}

// Use the clock so a delayed JS callback doesn't leave the dialog behind.
export function startProgressMessages(
  messages: readonly string[],
  update: (message: ProgressMessage) => void
): () => void {
  const started = performance.now()
  const lastIndex = messages.length - 1
  let timer: ReturnType<typeof setTimeout>

  function tick(): void {
    const elapsedMs = performance.now() - started
    const activeIndex = Math.floor(elapsedMs / MESSAGE_MS)
    if (activeIndex < lastIndex) {
      update({activeIndex})
      timer = setTimeout(tick, MESSAGE_MS - (elapsedMs % MESSAGE_MS))
    } else {
      const seconds = Math.floor(elapsedMs / 1000)
      update({
        activeIndex: lastIndex,
        elapsed: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
      })
      timer = setTimeout(tick, 1000 - (elapsedMs % 1000))
    }
  }

  tick()
  return () => {
    clearTimeout(timer)
  }
}
