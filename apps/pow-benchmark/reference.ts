import {hash} from 'node:crypto'
import {altcha} from './altcha'
import {
  benchmark,
  report,
  sha256Workload,
  type Search,
  type Workload,
} from './benchmark'

const search: Search = async (challenge, start, count) => {
  const input = Buffer.alloc(32)
  input.writeUInt32BE(challenge, 24)
  for (let nonce = start; nonce < start + count; nonce++) {
    input.writeUInt32BE(nonce, 28)
    if (hash('sha256', input, 'buffer').readUInt32BE() < 2 ** 14) return nonce
  }
  return -1
}

async function measure(workload: Workload, samples: number): Promise<void> {
  const result = await benchmark({workload, durationMs: 10000})
  if (!result) return
  const start = performance.now()
  for (let i = 0; i < samples; i++) {
    if (!(await workload.verify(0, workload.testNonce)))
      throw new Error('Verification failed')
  }
  const verifyUs = ((performance.now() - start) * 1000) / samples
  console.log(
    JSON.stringify({
      runtime: process.version,
      arch: process.arch,
      verifyUs,
      samples,
      ...report(result),
    })
  )
}

async function main(): Promise<void> {
  await measure(sha256Workload(search), 10000)
  await measure(altcha, 100)
}

void main()
