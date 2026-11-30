/**
 * Writes test-vectors/noble-compat-vectors.json.
 *
 * Run with: pnpm tsx src/testVectors/generateNobleCompatVectors.ts (from packages/cryptography)
 *
 * Keys, derivations and proofs are deterministic. Password ciphertexts,
 * cryptobox seals, ECDSA signatures and ECIES ciphertexts are randomized:
 * the vectors pin the decrypt / verify direction for those.
 */
import {Array, pipe, Schema, String} from 'effect'
import {writeFileSync} from 'node:fs'
import {privateKeyHolderFromRaw} from '../KeyHolder'
import {curves} from '../KeyHolder/Curve.brand'
import {privatePemToRaw, publicRawFromPrivateRaw} from '../KeyHolder/keyUtils'
import {getCrypto} from '../getCrypto'
import {generateKeyPairFromSeed, seal} from '../operations/cryptobox'
import {ecdsaSign} from '../operations/ecdsa'
import {eciesGTMEncrypt} from '../operations/ecies'
import {eciesLegacyEncrypt} from '../operations/eciesLegacy'
import {
  deriveBytes,
  deriveChatRecoveryProof,
  deriveKeyPairV2,
  derivePrivateKeyHolder,
} from '../operations/keyDerivation'
import {encryptWithPassword} from '../operations/passwordEncryption'
import {
  NOBLE_COMPAT_VECTORS_RELATIVE_PATH,
  NobleCompatVectorsFile,
  SECP256K1_ORDER_HEX,
} from './nobleCompatVectorsFile'

const sha256 = (label: string): Buffer =>
  getCrypto().createHash('sha256').update(label).digest()

const orderMinus = (delta: bigint): string =>
  (BigInt(`0x${SECP256K1_ORDER_HEX}`) - delta).toString(16).padStart(64, '0')

const leadingZeroScalar = Buffer.concat([
  Buffer.from([0]),
  sha256('vexl-noble-compat-leading-zero').subarray(0, 31),
])

const privateKeysRawHex: ReadonlyArray<readonly [string, string]> = [
  ['random', sha256('vexl-noble-compat-random').toString('hex')],
  ['leading-zero-32-bytes', leadingZeroScalar.toString('hex')],
  ['leading-zero-31-bytes', leadingZeroScalar.subarray(1).toString('hex')],
  ['two-leading-zeros-32-bytes', `0000${'ab'.repeat(30)}`],
  ['two-leading-zeros-30-bytes', 'ab'.repeat(30)],
  ['one', '01'],
  ['order-minus-one', orderMinus(1n)],
]

const invalidPrivateKeysRawHex = [
  '00'.repeat(32),
  SECP256K1_ORDER_HEX,
  orderMinus(-1n),
  'ff'.repeat(32),
]

const messages = [
  '',
  'vexl',
  'Příliš žluťoučký kůň úpěl ďábelské ódy 🐎₿ こんにちは مرحبا',
  'vexl '.repeat(400),
]

const hashedSeedHex = sha256('vexl-noble-compat-seed').toString('hex')

const masterSeedsHex = [
  '00'.repeat(32),
  pipe(
    Array.makeBy(32, (i) => i.toString(16).padStart(2, '0')),
    Array.join('')
  ),
  hashedSeedHex,
]

const paths = ['', 'offers', 'chat/0', 'čeština/🔑', 'p'.repeat(1000)]

const keys = Array.map(privateKeysRawHex, ([id, privateKeyRawHex]) => {
  const raw = Buffer.from(privateKeyRawHex, 'hex')
  const holder = privateKeyHolderFromRaw(raw, curves.secp256k1)
  return {
    id,
    privateKeyRawHex,
    publicKeyRawHex: publicRawFromPrivateRaw(raw, curves.secp256k1).toString(
      'hex'
    ),
    ...holder,
    pemRoundTripPrivateKeyRawHex: privatePemToRaw(
      holder.privateKeyPemBase64
    ).privateKey.toString('hex'),
  }
})

const keyById = (id: string): (typeof keys)[number] => {
  const key = Array.findFirst(keys, (k) => k.id === id)
  if (key._tag === 'None') throw new Error(`Unknown key ${id}`)
  return key.value
}

const signingKeyIds = ['random', 'leading-zero-32-bytes', 'one']

const forEachKeyAndMessage = async <T>(
  messageList: readonly string[],
  f: (keyId: string, message: string) => Promise<T>
): Promise<T[]> =>
  await Promise.all(
    Array.flatMap(signingKeyIds, (keyId) =>
      Array.map(messageList, async (message) => await f(keyId, message))
    )
  )

const seedsAndPaths = Array.flatMap(masterSeedsHex, (masterSeedHex) =>
  Array.map(paths, (path) => ({masterSeedHex, path}))
)

const seedBytes = (masterSeedHex: string): Uint8Array =>
  new Uint8Array(Buffer.from(masterSeedHex, 'hex'))

const toDeriveBytesVector = (
  masterSeedHex: string,
  path: string,
  length: number
): {
  masterSeedHex: string
  path: string
  length: number
  outputHex: string
} => ({
  masterSeedHex,
  path,
  length,
  outputHex: Buffer.from(
    deriveBytes(seedBytes(masterSeedHex), path, length)
  ).toString('hex'),
})

const publicKeyPairs: ReadonlyArray<readonly [string, string]> = [
  ['', ''],
  [keyById('random').publicKeyPemBase64, keyById('one').publicKeyPemBase64],
  ['V2_PUB_čeština', 'V2_PUB_🔑'],
  ['a'.repeat(2000), 'b'.repeat(2000)],
]

async function main(): Promise<void> {
  const cryptoboxKeyPair = await generateKeyPairFromSeed(
    sha256('vexl-noble-compat-cryptobox')
  )

  const vectors: NobleCompatVectorsFile = {
    keys,
    invalidPrivateKeysRawHex,
    deriveBytes: [
      ...Array.map(seedsAndPaths, ({masterSeedHex, path}) =>
        toDeriveBytesVector(masterSeedHex, path, 32)
      ),
      ...Array.map([1, 31, 33, 64, 255 * 32], (length) =>
        toDeriveBytesVector(hashedSeedHex, 'offers', length)
      ),
    ],
    derivedKeys: await Promise.all(
      Array.map(seedsAndPaths, async ({masterSeedHex, path}) => ({
        masterSeedHex,
        path,
        ...derivePrivateKeyHolder(seedBytes(masterSeedHex), path),
        keyPairV2: await deriveKeyPairV2(seedBytes(masterSeedHex), path),
      }))
    ),
    chatRecoveryProofs: Array.flatMap(masterSeedsHex, (masterSeedHex) =>
      Array.map(publicKeyPairs, ([myPublicKey, otherSidePublicKey]) => ({
        masterSeedHex,
        myPublicKey,
        otherSidePublicKey,
        proof: deriveChatRecoveryProof(seedBytes(masterSeedHex), {
          myPublicKey,
          otherSidePublicKey,
        }),
      }))
    ),
    passwordEncryption: await Promise.all(
      Array.flatMap(['correct horse', 'heslo-čšř-🔑'], (password) =>
        Array.map(messages, async (plaintext) => ({
          password,
          plaintext,
          ciphertext: await encryptWithPassword({data: plaintext, password}),
        }))
      )
    ),
    cryptobox: {
      keyPair: cryptoboxKeyPair,
      sealed: await Promise.all(
        Array.map(messages, async (plaintext) => ({
          plaintext,
          ciphertext: await seal(plaintext, cryptoboxKeyPair.publicKey),
        }))
      ),
    },
    ecdsa: await forEachKeyAndMessage(messages, async (keyId, challenge) => ({
      keyId,
      challenge,
      signature: ecdsaSign({
        challenge,
        privateKey: keyById(keyId).privateKeyPemBase64,
      }),
    })),
    // eciesGTMDecrypt rejects an empty ciphertext part, so '' never round-trips.
    eciesGTM: await forEachKeyAndMessage(
      Array.filter(messages, String.isNonEmpty),
      async (keyId, plaintext) => ({
        keyId,
        plaintext,
        ciphertext: await eciesGTMEncrypt({
          publicKey: keyById(keyId).publicKeyPemBase64,
          data: plaintext,
        }),
      })
    ),
    eciesLegacy: await forEachKeyAndMessage(
      messages,
      async (keyId, plaintext) => ({
        keyId,
        plaintext,
        ciphertext: await eciesLegacyEncrypt({
          publicKey: keyById(keyId).publicKeyPemBase64,
          data: plaintext,
        }),
      })
    ),
  }

  const outputUrl = new URL(
    `../../${NOBLE_COMPAT_VECTORS_RELATIVE_PATH}`,
    import.meta.url
  )
  writeFileSync(
    outputUrl,
    `${JSON.stringify(Schema.encodeSync(NobleCompatVectorsFile)(vectors), null, 2)}\n`
  )
  console.log(`Wrote ${outputUrl.pathname}`)
}

void main()
