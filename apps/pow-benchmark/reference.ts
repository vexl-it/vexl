import {hash} from 'node:crypto'
import {benchmark, report, verify, type Search} from './benchmark'

const search: Search = async (challenge, start, count) => {
  const input = Buffer.alloc(32)
  input.writeUInt32BE(challenge, 24)
  for (let nonce = start; nonce < start + count; nonce++) {
    input.writeUInt32BE(nonce, 28)
    if (hash('sha256', input, 'buffer').readUInt32BE() < 2 ** 14) return nonce
  }
  return -1
}

async function main(): Promise<void> {
  const result = await benchmark({search, durationMs: 10000})
  if (!result) return
  const samples = 10000
  const start = performance.now()
  for (let i = 0; i < samples; i++) {
    if (!verify(0, 204804)) throw new Error('Verification failed')
  }
  const verifyUs = ((performance.now() - start) * 1000) / samples
  console.log(
    JSON.stringify({
      runtime: process.version,
      arch: process.arch,
      verifyUs,
      ...report(result),
    })
  )
}

void main()
