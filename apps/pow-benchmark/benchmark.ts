import {sha256} from '@noble/hashes/sha2.js'
import {Array, Order} from 'effect'

export type Search = (
  challenge: number,
  start: number,
  count: number
) => Promise<number>

export interface Workload {
  id: 'sha256-18-v1' | 'altcha-v2-pbkdf2-sha256-5000-00'
  batch: number
  testStart: number
  testNonce: number
  search: Search
  verify: (challenge: number, nonce: number) => boolean | Promise<boolean>
}

export function sha256Workload(search: Search): Workload {
  return {
    id: 'sha256-18-v1',
    batch: 8192,
    testStart: 204800,
    testNonce: 204804,
    search,
    verify,
  }
}

export function verify(challenge: number, nonce: number): boolean {
  const input = new DataView(new ArrayBuffer(32))
  input.setUint32(24, challenge)
  input.setUint32(28, nonce)
  const digest = sha256(new Uint8Array(input.buffer))
  return new DataView(digest.buffer, digest.byteOffset).getUint32(0) < 2 ** 14
}

export interface Progress {
  elapsedMs: number
  attempts: number
  proofs: number
}

export interface Result extends Progress {
  benchmark: Workload['id']
  solveMs: number[]
  firstHalfRate: number
  secondHalfRate: number
}

export function attemptsPerSecond(progress: Progress): number {
  return Math.round((progress.attempts * 1000) / progress.elapsedMs)
}

type Report = Omit<Result, 'attempts'> & {
  medianMs?: number
  p95Ms?: number
} & (
    | {hashes: number; hashesPerSecond: number}
    | {attempts: number; attemptsPerSecond: number}
  )

export function report(result: Result): Report {
  const sorted = Array.sort(result.solveMs, Order.number)
  const percentile = (fraction: number): number | undefined =>
    sorted[Math.ceil(sorted.length * fraction) - 1]
  const {attempts, ...rest} = result
  const rate = attemptsPerSecond(result)
  return {
    ...rest,
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    ...(result.benchmark === 'sha256-18-v1'
      ? {hashes: attempts, hashesPerSecond: rate}
      : {attempts, attemptsPerSecond: rate}),
  }
}

export async function benchmark({
  workload,
  durationMs,
  signal,
  progress,
  now = () => performance.now(),
}: {
  workload: Workload
  durationMs: number
  signal?: AbortSignal
  progress?: (update: Progress) => void
  now?: () => number
}): Promise<Result | undefined> {
  const {search, verify, testStart, testNonce, batch} = workload
  // Check byte order and target against a known answer before timing.
  if ((await search(0, testStart, 8)) !== testNonce)
    throw new Error('Self-test failed')
  const solveMs: number[] = []
  const started = now()
  let elapsedMs = 0
  let lastUpdate = 0
  let lastProof = 0
  let start = 0
  let attempts = 0
  let halfMs = 0
  let halfAttempts = 0
  while (elapsedMs < durationMs) {
    if (signal?.aborted) return
    const nonce = await search(solveMs.length, start, batch)
    if (signal?.aborted) return
    if (nonce === -1) {
      attempts += batch
      start += batch
    } else {
      if (
        !Number.isInteger(nonce) ||
        nonce < start ||
        nonce >= start + batch ||
        !(await verify(solveMs.length, nonce))
      ) {
        throw new Error('Invalid proof')
      }
      if (signal?.aborted) return
      attempts += nonce - start + 1
      start = 0
      const solved = now() - started
      solveMs.push(solved - lastProof)
      lastProof = solved
    }
    elapsedMs = now() - started
    if (elapsedMs < durationMs / 2) {
      halfMs = elapsedMs
      halfAttempts = attempts
    }
    if (elapsedMs - lastUpdate >= 200) {
      progress?.({elapsedMs, attempts, proofs: solveMs.length})
      lastUpdate = elapsedMs
    }
  }
  return {
    benchmark: workload.id,
    elapsedMs,
    attempts,
    proofs: solveMs.length,
    solveMs,
    firstHalfRate: halfMs ? Math.round((1000 * halfAttempts) / halfMs) : 0,
    secondHalfRate: Math.round(
      (1000 * (attempts - halfAttempts)) / (elapsedMs - halfMs)
    ),
  }
}
