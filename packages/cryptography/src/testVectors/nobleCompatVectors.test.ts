import {Array, Schema} from 'effect'
import sodium from 'libsodium-wrappers'
import crypto from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {
  generatePrivateKey,
  importKeyPair,
  privateKeyHolderFromRaw,
} from '../KeyHolder'
import {curves} from '../KeyHolder/Curve.brand'
import {privatePemToRaw, publicRawFromPrivateRaw} from '../KeyHolder/keyUtils'
import {unseal} from '../operations/cryptobox'
import {ecdsaVerify} from '../operations/ecdsa'
import {eciesGTMDecrypt} from '../operations/ecies'
import {eciesLegacyDecrypt} from '../operations/eciesLegacy'
import {
  deriveBytes,
  deriveChatRecoveryProof,
  deriveKeyPairV2,
  derivePrivateKeyHolder,
} from '../operations/keyDerivation'
import {
  decryptWithPassword,
  encryptWithPassword,
} from '../operations/passwordEncryption'
import {
  NOBLE_COMPAT_VECTORS_RELATIVE_PATH,
  NobleCompatVectorsFile,
} from './nobleCompatVectorsFile'

const vectors = Schema.decodeUnknownSync(NobleCompatVectorsFile)(
  JSON.parse(
    readFileSync(
      join(__dirname, '../..', NOBLE_COMPAT_VECTORS_RELATIVE_PATH),
      'utf8'
    )
  )
)

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex')
const fromHex = (value: string): Buffer => Buffer.from(value, 'hex')
const seed = (value: string): Uint8Array => new Uint8Array(fromHex(value))

const keyById = (id: string): (typeof vectors.keys)[number] => {
  const key = Array.findFirst(vectors.keys, (k) => k.id === id)
  if (key._tag === 'None') throw new Error(`Unknown key ${id}`)
  return key.value
}

const nodePublicKeyHex = (privateKeyRaw: Buffer): string => {
  const ecdh = crypto.createECDH('secp256k1')
  ecdh.setPrivateKey(privateKeyRaw)
  return ecdh.getPublicKey('hex')
}

describe('@noble compatibility vectors', () => {
  describe('secp256k1 keys', () => {
    it.each(vectors.keys)('key $id', (key) => {
      const raw = fromHex(key.privateKeyRawHex)

      expect(hex(publicRawFromPrivateRaw(raw, curves.secp256k1))).toEqual(
        key.publicKeyRawHex
      )
      expect(nodePublicKeyHex(raw)).toEqual(key.publicKeyRawHex)
      expect(privateKeyHolderFromRaw(raw, curves.secp256k1)).toEqual({
        privateKeyPemBase64: key.privateKeyPemBase64,
        publicKeyPemBase64: key.publicKeyPemBase64,
      })
      expect(importKeyPair(key.privateKeyPemBase64).publicKeyPemBase64).toEqual(
        key.publicKeyPemBase64
      )

      const roundTripped = privatePemToRaw(key.privateKeyPemBase64)
      expect(hex(roundTripped.privateKey)).toEqual(
        key.pemRoundTripPrivateKeyRawHex
      )
      expect(hex(roundTripped.publicKey)).toEqual(key.publicKeyRawHex)
    })

    it.each(vectors.invalidPrivateKeysRawHex)(
      'rejects out of range scalar %s',
      (privateKeyRawHex) => {
        expect(() =>
          publicRawFromPrivateRaw(fromHex(privateKeyRawHex), curves.secp256k1)
        ).toThrow()
      }
    )

    it('generated keys match the node secp256k1 implementation', () => {
      Array.forEach(Array.range(1, 100), () => {
        const holder = generatePrivateKey()
        const {privateKey, publicKey} = privatePemToRaw(
          holder.privateKeyPemBase64
        )
        expect(hex(publicKey)).toEqual(nodePublicKeyHex(privateKey))
        expect(importKeyPair(holder.privateKeyPemBase64)).toEqual(holder)
      })
    })
  })

  describe('key derivation', () => {
    it.each(vectors.deriveBytes)(
      'deriveBytes #%# ($length bytes)',
      ({masterSeedHex, path, length, outputHex}) => {
        expect(hex(deriveBytes(seed(masterSeedHex), path, length))).toEqual(
          outputHex
        )
      }
    )

    it.each(vectors.derivedKeys)(
      'derived keys #%#',
      async ({masterSeedHex, path, keyPairV2, ...privateKeyHolder}) => {
        expect(derivePrivateKeyHolder(seed(masterSeedHex), path)).toEqual(
          privateKeyHolder
        )
        expect(await deriveKeyPairV2(seed(masterSeedHex), path)).toEqual(
          keyPairV2
        )
      }
    )

    it.each(vectors.chatRecoveryProofs)(
      'chat recovery proof',
      ({masterSeedHex, proof, ...publicKeys}) => {
        expect(
          deriveChatRecoveryProof(seed(masterSeedHex), publicKeys)
        ).toEqual(proof)
      }
    )
  })

  describe('password encryption', () => {
    afterEach(() => {
      jest.restoreAllMocks()
    })

    it.each(vectors.passwordEncryption)(
      'decrypts and reproduces the stored ciphertext',
      async ({password, plaintext, ciphertext}) => {
        expect(await decryptWithPassword({data: ciphertext, password})).toEqual(
          plaintext
        )

        const stored = Buffer.from(ciphertext, 'base64')
        jest
          .spyOn(crypto, 'randomBytes')
          .mockImplementationOnce(() => stored.subarray(0, 16))
          .mockImplementationOnce(() => stored.subarray(16, 28))
        expect(await encryptWithPassword({data: plaintext, password})).toEqual(
          ciphertext
        )
      }
    )
  })

  describe('cryptobox', () => {
    const {keyPair, sealed} = vectors.cryptobox

    it.each(sealed)('unseals stored ciphertext', async (vector) => {
      expect(await unseal(vector.ciphertext, keyPair)).toEqual(vector.plaintext)
    })

    it.each(sealed)(
      'unseals stored ciphertext with the sha512 key conversion used on mobile',
      async (vector) => {
        await sodium.ready
        const native = sodium.crypto_sign_ed25519_sk_to_curve25519
        Reflect.deleteProperty(sodium, 'crypto_sign_ed25519_sk_to_curve25519')
        try {
          expect(typeof sodium.crypto_sign_ed25519_sk_to_curve25519).toEqual(
            'undefined'
          )
          expect(await unseal(vector.ciphertext, keyPair)).toEqual(
            vector.plaintext
          )
        } finally {
          Object.assign(sodium, {crypto_sign_ed25519_sk_to_curve25519: native})
        }
      }
    )
  })

  describe('keys in use by node crypto operations', () => {
    it.each(vectors.ecdsa)(
      'verifies signature by $keyId',
      ({keyId, challenge, signature}) => {
        expect(
          ecdsaVerify({
            challenge,
            signature,
            pubKey: keyById(keyId).publicKeyPemBase64,
          })
        ).toBe(true)
      }
    )

    it.each(vectors.eciesGTM)(
      'decrypts eciesGTM for $keyId',
      async ({keyId, plaintext, ciphertext}) => {
        expect(
          await eciesGTMDecrypt({
            privateKey: keyById(keyId).privateKeyPemBase64,
            data: ciphertext,
          })
        ).toEqual(plaintext)
      }
    )

    it.each(vectors.eciesLegacy)(
      'decrypts eciesLegacy for $keyId',
      async ({keyId, plaintext, ciphertext}) => {
        expect(
          await eciesLegacyDecrypt({
            privateKey: keyById(keyId).privateKeyPemBase64,
            data: ciphertext,
          })
        ).toEqual(plaintext)
      }
    )
  })
})
