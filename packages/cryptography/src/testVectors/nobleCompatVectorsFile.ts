import {Schema} from 'effect/index'
import {PrivateKeyPemBase64, PublicKeyPemBase64} from '../KeyHolder/brands'
import {KeyPairV2} from '../KeyHolder/brandsV2'

/**
 * Golden vectors for every exported function that reaches @noble, generated
 * by generateNobleCompatVectors.ts. They pin the bytes that installed apps
 * and the backend already exchange and store, so a @noble upgrade must
 * reproduce them unchanged.
 */

export const NOBLE_COMPAT_VECTORS_RELATIVE_PATH =
  'test-vectors/noble-compat-vectors.json'

export const SECP256K1_ORDER_HEX =
  'fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'

const KeyVector = Schema.Struct({
  id: Schema.String,
  privateKeyRawHex: Schema.String,
  publicKeyRawHex: Schema.String,
  privateKeyPemBase64: PrivateKeyPemBase64,
  publicKeyPemBase64: PublicKeyPemBase64,
  pemRoundTripPrivateKeyRawHex: Schema.String,
})

const DeriveBytesVector = Schema.Struct({
  masterSeedHex: Schema.String,
  path: Schema.String,
  length: Schema.Number,
  outputHex: Schema.String,
})

const DerivedKeysVector = Schema.Struct({
  masterSeedHex: Schema.String,
  path: Schema.String,
  privateKeyPemBase64: PrivateKeyPemBase64,
  publicKeyPemBase64: PublicKeyPemBase64,
  keyPairV2: KeyPairV2,
})

const ChatRecoveryProofVector = Schema.Struct({
  masterSeedHex: Schema.String,
  myPublicKey: Schema.String,
  otherSidePublicKey: Schema.String,
  proof: Schema.String,
})

const PasswordVector = Schema.Struct({
  password: Schema.String,
  plaintext: Schema.String,
  ciphertext: Schema.String,
})

const CiphertextVector = Schema.Struct({
  keyId: Schema.String,
  plaintext: Schema.String,
  ciphertext: Schema.String,
})

const SignatureVector = Schema.Struct({
  keyId: Schema.String,
  challenge: Schema.String,
  signature: Schema.String,
})

export const NobleCompatVectorsFile = Schema.Struct({
  keys: Schema.Array(KeyVector),
  invalidPrivateKeysRawHex: Schema.Array(Schema.String),
  deriveBytes: Schema.Array(DeriveBytesVector),
  derivedKeys: Schema.Array(DerivedKeysVector),
  chatRecoveryProofs: Schema.Array(ChatRecoveryProofVector),
  passwordEncryption: Schema.Array(PasswordVector),
  cryptobox: Schema.Struct({
    keyPair: KeyPairV2,
    sealed: Schema.Array(
      Schema.Struct({plaintext: Schema.String, ciphertext: Schema.String})
    ),
  }),
  ecdsa: Schema.Array(SignatureVector),
  eciesGTM: Schema.Array(CiphertextVector),
  eciesLegacy: Schema.Array(CiphertextVector),
})
export type NobleCompatVectorsFile = typeof NobleCompatVectorsFile.Type
