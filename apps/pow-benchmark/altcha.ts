import {hexToBytes} from '@noble/hashes/utils.js'
import {solveChallenge, type ChallengeParameters} from 'altcha-lib'
import {deriveKey} from 'altcha-lib/algorithms/web/pbkdf2'
import {type Workload} from './benchmark'

function parameters(challenge: number): ChallengeParameters {
  return {
    algorithm: 'PBKDF2/SHA-256',
    cost: 5000,
    keyLength: 32,
    keyPrefix: '00',
    nonce: challenge.toString(16).padStart(32, '0'),
    salt: '01'.repeat(16),
  }
}

export const altcha: Workload = {
  id: 'altcha-v2-pbkdf2-sha256-5000-00',
  batch: 8,
  testStart: 64,
  testNonce: 71,
  async search(challenge, start, count) {
    const controller = new AbortController()
    let attempts = 0
    const solution = await solveChallenge({
      challenge: {parameters: parameters(challenge)},
      controller,
      counterStart: start,
      timeout: 0,
      async deriveKey(params, salt, password) {
        const key = await deriveKey(params, salt, password)
        // ALTCHA checks the current key before observing abort on the next trial.
        if (++attempts === count) controller.abort()
        return key
      },
    })
    return solution?.counter ?? -1
  },
  async verify(challenge, counter) {
    const params = parameters(challenge)
    const password = new DataView(new ArrayBuffer(20))
    password.setUint32(12, challenge)
    password.setUint32(16, counter)
    const {derivedKey} = await deriveKey(
      params,
      hexToBytes(params.salt),
      new Uint8Array(password.buffer)
    )
    return derivedKey[0] === 0
  },
}
