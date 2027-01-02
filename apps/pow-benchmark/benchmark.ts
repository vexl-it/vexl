import {sha256} from '@noble/hashes/sha2.js'
import {Array, Order} from 'effect'

export type Search = (
  challenge: number,
  start: number,
  count: number
) => Promise<number>

export function verify(challenge: number, nonce: number): boolean {
  const input = new DataView(new ArrayBuffer(32))
  input.setUint32(24, challenge)
  input.setUint32(28, nonce)
  const digest = sha256(new Uint8Array(input.buffer))
  return new DataView(digest.buffer, digest.byteOffset).getUint32(0) < 2 ** 14
}

export interface Progress {
  elapsedMs: number
  hashes: number
  proofs: number
}

export interface Result extends Progress {
  solveMs: number[]
  firstHalfRate: number
  secondHalfRate: number
}

export function hashesPerSecond(progress: Progress): number {
  return Math.round((progress.hashes * 1000) / progress.elapsedMs)
}

export function report(result: Result): Result & {
  benchmark: string
  hashesPerSecond: number
  medianMs?: number
  p95Ms?: number
} {
  const sorted = Array.sort(result.solveMs, Order.number)
  const percentile = (fraction: number): number | undefined =>
    sorted[Math.ceil(sorted.length * fraction) - 1]
  return {
    benchmark: 'sha256-18-v1',
    hashesPerSecond: hashesPerSecond(result),
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    ...result,
  }
}

export async function benchmark({
  search,
  durationMs,
  signal,
  progress,
  now = () => performance.now(),
}: {
  search: Search
  durationMs: number
  signal?: AbortSignal
  progress?: (update: Progress) => void
  now?: () => number
}): Promise<Result | undefined> {
  // Check byte order and target against a known answer before timing.
  if ((await search(0, 204800, 8)) !== 204804)
    throw new Error('Self-test failed')
  const solveMs: number[] = []
  const batch = 8192
  const started = now()
  let elapsedMs = 0
  let lastUpdate = 0
  let lastProof = 0
  let start = 0
  let hashes = 0
  let halfMs = 0
  let halfHashes = 0
  while (elapsedMs < durationMs) {
    if (signal?.aborted) return
    const nonce = await search(solveMs.length, start, batch)
    if (signal?.aborted) return
    if (nonce === -1) {
      hashes += batch
      start += batch
    } else {
      if (
        !Number.isInteger(nonce) ||
        nonce < start ||
        nonce >= start + batch ||
        !verify(solveMs.length, nonce)
      ) {
        throw new Error('Invalid proof')
      }
      hashes += nonce - start + 1
      start = 0
      const solved = now() - started
      solveMs.push(solved - lastProof)
      lastProof = solved
    }
    elapsedMs = now() - started
    if (elapsedMs < durationMs / 2) {
      halfMs = elapsedMs
      halfHashes = hashes
    }
    if (elapsedMs - lastUpdate >= 200) {
      progress?.({elapsedMs, hashes, proofs: solveMs.length})
      lastUpdate = elapsedMs
    }
  }
  return {
    elapsedMs,
    hashes,
    proofs: solveMs.length,
    solveMs,
    firstHalfRate: halfMs ? Math.round((1000 * halfHashes) / halfMs) : 0,
    secondHalfRate: Math.round(
      (1000 * (hashes - halfHashes)) / (elapsedMs - halfMs)
    ),
  }
}
