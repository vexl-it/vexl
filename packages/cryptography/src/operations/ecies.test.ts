import {Schema} from 'effect/index'
import {PrivateKeyPemBase64, generatePrivateKey} from '../KeyHolder'
import {normalizeCurveName} from '../KeyHolder/Curve.brand'
import {privateRawToPem} from '../KeyHolder/keyUtils'
import {
  eciesCTRDecrypt,
  eciesCTREncrypt,
  eciesGTMDecrypt,
  eciesGTMEncrypt,
} from './ecies'

const privateKey = generatePrivateKey()

const tamperPart = (encrypted: string, index: number): string => {
  const parts = encrypted.split('.')
  const bytes = Buffer.from(parts[index] ?? '', 'base64')
  bytes.writeUInt8(bytes.readUInt8(bytes.length - 1) ^ 1, bytes.length - 1)
  parts[index] = bytes.toString('base64')
  return parts.join('.')
}

describe('ECIES GTM', () => {
  it('Should successfully encrypt and decrypt', async () => {
    const data = 'Some data'
    const encrypted = await eciesGTMEncrypt({
      data,
      publicKey: privateKey.publicKeyPemBase64,
    })
    const decrypted = await eciesGTMDecrypt({
      data: encrypted,
      privateKey: privateKey.privateKeyPemBase64,
    })
    expect(decrypted).toEqual(data)
  })

  it('Should decrypt a static message as expected', async () => {
    const privateKey2 = Schema.decodeSync(PrivateKeyPemBase64)(
      privateRawToPem(
        Buffer.from('6HizupRO2bZAhj4UHOB3uQsatrDJll8t1LSnxg==', 'base64'),
        normalizeCurveName('secp224r1')
      ).toString('base64')
    )

    const decrypted = await eciesGTMDecrypt({
      privateKey: privateKey2,
      data: '000.EO6P607oYKTZoOeADy8j5Pan5pI=.y+3Vw0lSibr9Z1Ian4UZpzM5Ugzzwotv4l1+spJDPFc=.A5PrXbHvS1hLwfmmspTz3yC2T87f2CIGfWwSVSI=.9LqmTKZm9TCLGvz7dV2Nzg==',
    })

    expect(decrypted).toEqual('Some another message')
  })

  it.each([
    ['cipher text', 1],
    ['mac', 2],
    ['epk', 3],
    ['security tag', 4],
  ])('Should reject a message with a tampered %s', async (_name, index) => {
    const encrypted = await eciesGTMEncrypt({
      publicKey: privateKey.publicKeyPemBase64,
      data: 'Some message',
    })

    await expect(
      eciesGTMDecrypt({
        privateKey: privateKey.privateKeyPemBase64,
        data: tamperPart(encrypted, index),
      })
    ).rejects.toThrow()
  })
})

describe('ECIES CTR', () => {
  it('Should successfully encrypt and decrypt', async () => {
    const data = 'Some data'
    const encrypted = await eciesCTREncrypt({
      data,
      publicKey: privateKey.publicKeyPemBase64,
    })
    const decrypted = await eciesCTRDecrypt({
      data: encrypted,
      privateKey: privateKey.privateKeyPemBase64,
    })
    expect(decrypted).toEqual(data)
  })

  it('Should decrypt a static message as expected', async () => {
    const privateKey2 = Schema.decodeSync(PrivateKeyPemBase64)(
      privateRawToPem(
        Buffer.from('6HizupRO2bZAhj4UHOB3uQsatrDJll8t1LSnxg==', 'base64'),
        normalizeCurveName('secp224r1')
      ).toString('base64')
    )

    const decrypted = await eciesCTRDecrypt({
      privateKey: privateKey2,
      data: '000.BQvz3B8hFqixnChbCFQEYfl+rxQ=.aqooJnPEuU9boeKX8lMwI5DdzNPrzwM/Fdi1Yvvkbaw=.BELHvH8luv0F69YlhN28BnLDG8RcZc4Gby+fhVA7AIMkSEmmIZd+bMmxWazXjf6DVtYEFAeih3ln',
    })

    expect(decrypted).toEqual('Some another message')
  })

  it.each([
    ['cipher text', 1],
    ['mac', 2],
    ['epk', 3],
  ])('Should reject a message with a tampered %s', async (_name, index) => {
    const encrypted = await eciesCTREncrypt({
      publicKey: privateKey.publicKeyPemBase64,
      data: 'Some message',
    })

    await expect(
      eciesCTRDecrypt({
        privateKey: privateKey.privateKeyPemBase64,
        data: tamperPart(encrypted, index),
      })
    ).rejects.toThrow()
  })
})
