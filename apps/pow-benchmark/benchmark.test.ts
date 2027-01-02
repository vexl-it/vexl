import assert from 'node:assert/strict'
import {test} from 'node:test'
import {benchmark, report, verify} from './benchmark'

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
    search: async (challenge, start, count) => {
      if (count === 8) return 204804
      time += 10
      if (time === 270) {
        assert.equal(challenge, 1)
        assert.equal(start, 0)
      }
      return start === 204800 ? 204804 : -1
    },
  })
  assert.deepEqual(result, {
    elapsedMs: 270,
    hashes: 204805 + 8192,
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
    benchmark({...options, search: async () => -1}),
    /Self-test/
  )
  await assert.rejects(
    benchmark({
      ...options,
      search: async (_, start) => (start === 0 ? 0 : 204804),
    }),
    /Invalid proof/
  )
  const interrupted = await benchmark({
    ...options,
    search: async (_, start) => {
      if (start === 0) controller.abort()
      return 204804
    },
  })
  assert.equal(interrupted, undefined)
})

void test('reports nearest-rank percentiles only for completed proofs', () => {
  const run = {
    elapsedMs: 10000,
    hashes: 300000,
    proofs: 0,
    solveMs: [],
    firstHalfRate: 30000,
    secondHalfRate: 30000,
  }
  assert.equal(report(run).medianMs, undefined)
  const summary = report({...run, proofs: 3, solveMs: [3000, 5000, 1000]})
  assert.equal(summary.medianMs, 3000)
  assert.equal(summary.p95Ms, 5000)
  assert.equal(summary.hashesPerSecond, 30000)
})
