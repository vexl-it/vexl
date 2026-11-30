import {secp256k1} from '@noble/curves/secp256k1.js'
import {Schema} from 'effect/index'
import {getCrypto} from '../getCrypto'
import {curves, normalizeCurveName, type Curve} from './Curve.brand'
import ECConverter from './ECConverter'
import {PublicKeyPemBase64, type PrivateKeyPemBase64} from './brands'

function decodeBase64Url(string: string): Buffer {
  // Replace non-url compatible chars with base64 standard chars
  let urlUnsafe = string.replace(/-/g, '+').replace(/_/g, '/')

  // Pad out with standard base64 required padding characters
  const pad = urlUnsafe.length % 4
  if (pad !== 0) {
    if (pad === 1) {
      throw new Error(
        'InvalidLengthError: Input base64url string is the wrong length to determine padding'
      )
    }
    urlUnsafe += new Array(5 - pad).join('=')
  }

  return Buffer.from(urlUnsafe, 'base64')
}

function base64pemKeyToUtf8(
  key: PrivateKeyPemBase64 | PublicKeyPemBase64
): string {
  return Buffer.from(key, 'base64').toString('utf-8')
}

// On mobile createECDH comes from crypto-browserify (elliptic), which is far
// slower on Hermes than noble.
export function publicRawFromPrivateRaw(
  privateKeyRaw: Buffer,
  curve: Curve
): Buffer {
  if (curve === curves.secp256k1)
    // A bigint also takes the shorter keys createECDH().getPrivateKey() returns.
    return Buffer.from(
      secp256k1.Point.BASE.multiply(
        BigInt(`0x${privateKeyRaw.toString('hex')}`)
      ).toBytes(false)
    )

  const ecdh = getCrypto().createECDH(curve)
  ecdh.setPrivateKey(privateKeyRaw)
  return ecdh.getPublicKey()
}

export function privateRawToPem(
  rawPriv: Buffer,
  curve: Curve,
  publicKeyRaw = publicRawFromPrivateRaw(rawPriv, curve)
): Buffer {
  const key = new ECConverter({
    privateKey: rawPriv,
    publicKey: publicKeyRaw,
    curve,
  })

  return key.toBuffer('pem')
}

export function publicPemFromPrivatePem(
  privateKey: PrivateKeyPemBase64
): PublicKeyPemBase64 {
  const {publicKey: publicKeyRaw, curve} = privatePemToRaw(privateKey)

  return Schema.decodeSync(PublicKeyPemBase64)(
    publicRawToPem(publicKeyRaw, curve).toString('base64')
  )
}

export function publicRawToPem(publicKeyRaw: Buffer, curve: Curve): Buffer {
  const key = new ECConverter({publicKey: publicKeyRaw, curve})
  return key.toBuffer('pem')
}

export function publicPemToRaw(publicKeyPem: PublicKeyPemBase64): {
  publicKey: Buffer
  curve: Curve
} {
  const key = new ECConverter(base64pemKeyToUtf8(publicKeyPem), 'pem')
  const json = key.toJSON()
  const curve = normalizeCurveName(json.crv)

  const publicKeyRaw = Buffer.concat([
    Buffer.from('04', 'hex'),
    decodeBase64Url(json.x),
    decodeBase64Url(json.y),
  ])

  return {
    curve,
    publicKey: publicKeyRaw,
  }
}

export function privatePemToRaw(privPemPKC8: PrivateKeyPemBase64): {
  privateKey: Buffer
  publicKey: Buffer
  curve: Curve
} {
  const key = new ECConverter(base64pemKeyToUtf8(privPemPKC8), 'pem')

  const json = key.toJSON()
  const curve = normalizeCurveName(json.crv)

  return {
    privateKey: decodeBase64Url(json.d as any),
    publicKey: Buffer.concat([
      Buffer.from('04', 'hex'),
      decodeBase64Url(json.x),
      decodeBase64Url(json.y),
    ]),
    curve,
  }
}

export function getCurveName(
  keyPemBase64: PublicKeyPemBase64 | PrivateKeyPemBase64
): Curve {
  const key = new ECConverter(Buffer.from(keyPemBase64, 'base64'), 'pem')
  const json = key.toJSON()
  return normalizeCurveName(json.crv)
}
