import assert from 'node:assert/strict'
import {test} from 'node:test'
import {altcha} from './altcha'
import {
  benchmark,
  report,
  sha256Workload,
  verify,
  type Result,
} from './benchmark'

void test('the fixed proof is bound to the challenge and nonce', () => {
  assert.ok(verify(0, 204804))
  assert.ok(!verify(1, 204804))
  assert.ok(!verify(0, 204803))
})

void test('counts the winning hash and work on the unfinished challenge', async () => {
  let time = 0
  const result = await benchmark({
    durationMs: 270,
    now: () => time,
    workload: sha256Workload(async (challenge, start, count) => {
      if (count === 8) return 204804
      time += 10
      if (time === 270) {
        assert.equal(challenge, 1)
        assert.equal(start, 0)
      }
      return start === 204800 ? 204804 : -1
    }),
  })
  assert.deepEqual(result, {
    elapsedMs: 270,
    benchmark: 'sha256-18-v1',
    attempts: 204805 + 8192,
    proofs: 1,
    solveMs: [260],
    firstHalfRate: 819200,
    secondHalfRate: Math.round(((12 * 8192 + 5 + 8192) * 1000) / 140),
  })
})

void test('refuses invalid results and discards interrupted runs', async () => {
  const controller = new AbortController()
  const options = {durationMs: 10, signal: controller.signal}
  await assert.rejects(
    benchmark({...options, workload: sha256Workload(async () => -1)}),
    /Self-test/
  )
  await assert.rejects(
    benchmark({
      ...options,
      workload: sha256Workload(async (_, start) => (start === 0 ? 0 : 204804)),
    }),
    /Invalid proof/
  )
  const interrupted = await benchmark({
    ...options,
    workload: sha256Workload(async (_, start) => {
      if (start === 0) controller.abort()
      return 204804
    }),
  })
  assert.equal(interrupted, undefined)
})

void test('reports nearest-rank percentiles only for completed proofs', () => {
  const run: Result = {
    benchmark: 'sha256-18-v1',
    elapsedMs: 10000,
    attempts: 300000,
    proofs: 0,
    solveMs: [],
    firstHalfRate: 30000,
    secondHalfRate: 30000,
  }
  assert.equal(report(run).medianMs, undefined)
  const summary = report({...run, proofs: 3, solveMs: [3000, 5000, 1000]})
  assert.equal(summary.medianMs, 3000)
  assert.equal(summary.p95Ms, 5000)
  assert.ok('hashesPerSecond' in summary)
  assert.equal(summary.hashesPerSecond, 30000)
  assert.equal(summary.hashes, 300000)
  assert.ok(!('attemptsPerSecond' in summary))
})

void test('ALTCHA resumes after an empty batch and checks the final trial', async () => {
  assert.equal(await altcha.search(0, 56, 8), -1)
  assert.equal(await altcha.search(0, 64, 8), 71)
  assert.equal(await altcha.search(0, 71, 8), 71)
  assert.ok(await altcha.verify(0, 71))
  assert.ok(!(await altcha.verify(0, 70)))
  assert.ok(!(await altcha.verify(1, 71)))
})

void test('ALTCHA counts derivations including the unfinished search', async () => {
  let time = 0
  const result = await benchmark({
    workload: {
      ...altcha,
      async search(challenge, start, count) {
        time++
        return await altcha.search(challenge, start, count)
      },
    },
    durationMs: 10,
    now: () => time,
  })
  assert.ok(result)
  const summary = report(result)
  assert.equal(summary.benchmark, altcha.id)
  assert.equal(summary.proofs, 1)
  assert.ok('attempts' in summary)
  assert.equal(summary.attempts, 80)
  assert.ok(!('hashesPerSecond' in summary))
})
