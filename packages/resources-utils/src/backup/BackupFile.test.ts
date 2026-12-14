import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {
  generateKeyPair,
  generateKeyPairFromSeed,
} from '@vexl-next/cryptography/src/operations/cryptobox'
import {Effect, Either, Schema} from 'effect'
import v3Backup from './__fixtures__/effect-v3.json'
import {
  BackupFile,
  BackupFileFromJson,
  BackupPin,
  decryptBackupFile,
  encryptBackupFile,
  EncryptedBackupFileFromJson,
  type EncryptedBackupFile,
} from './BackupFile'

const pin = Schema.decodeSync(BackupPin)('1234')

const makeBackup = async (): Promise<BackupFile> => {
  const privateKey = generatePrivateKey()
  const keyPairV2 = await generateKeyPair()
  return Schema.validateSync(BackupFile)({
    session: {
      phoneNumber: '+420733733733',
      sessionCredentials: {
        publicKey: privateKey.publicKeyPemBase64,
        hash: 'hash',
        signature: 'signature',
        vexlAuthHeader: {
          data: {hash: 'hash', pk: keyPairV2.publicKey},
          signature: 'CBSig-signature',
        },
      },
      privateKey,
      keyPairV2,
      isLiquidityProvider: false,
      realUserData: {
        userName: 'Satoshi',
        image: {
          base64: Buffer.alloc(3_000_000, 7).toString('base64'),
          extension: 'jpg',
        },
      },
    },
    masterSeed: '44'.repeat(32),
    legacyInboxKeys: [],
    legacyClubKeys: {},
    legacyClubKeysWaitingForAdmission: [],
  })
}

describe('backup file encryption', () => {
  it('restores a synthetic Effect v3 backup and preserves both JSON formats', async () => {
    const keyPair = await generateKeyPairFromSeed(Buffer.alloc(32, 3))
    const file = Schema.decodeSync(EncryptedBackupFileFromJson)(
      JSON.stringify(v3Backup.encrypted)
    )
    const backup = await Effect.runPromise(
      decryptBackupFile({file, pin, keyPair})
    )

    expect(JSON.parse(Schema.encodeSync(BackupFileFromJson)(backup))).toEqual(
      v3Backup.plaintext
    )
    expect(
      JSON.parse(Schema.encodeSync(EncryptedBackupFileFromJson)(file))
    ).toEqual(v3Backup.encrypted)
  })

  it('round-trips through JSON', async () => {
    const backup = await makeBackup()
    const keyPair = await generateKeyPair()

    const json = await Effect.runPromise(
      encryptBackupFile({backup, pin, publicKey: keyPair.publicKey}).pipe(
        Effect.flatMap(Schema.encode(EncryptedBackupFileFromJson))
      )
    )
    expect(json).not.toContain(backup.masterSeed)
    expect(json).not.toContain(backup.session.phoneNumber)

    const decrypted = await Effect.runPromise(
      Schema.decode(EncryptedBackupFileFromJson)(json).pipe(
        Effect.flatMap((file) => decryptBackupFile({file, pin, keyPair}))
      )
    )
    expect(decrypted).toEqual(backup)
  })

  it('stores only the last two digits of the phone number in the clear', async () => {
    const file = await Effect.runPromise(
      encryptBackupFile({
        backup: await makeBackup(),
        pin,
        publicKey: (await generateKeyPair()).publicKey,
      })
    )
    expect(file.phoneNumberLastDigits).toBe('33')

    const json = Schema.encodeSync(EncryptedBackupFileFromJson)(file)
    expect(Schema.decodeSync(EncryptedBackupFileFromJson)(json)).toEqual(file)
  })

  it('decodes a backup file without the phone number hint', async () => {
    const {publicKey} = await generateKeyPair()
    const file: EncryptedBackupFile = {
      version: 1,
      publicKey,
      ciphertext: 'abcd',
    }
    expect(
      Schema.decodeSync(EncryptedBackupFileFromJson)(JSON.stringify(file))
    ).toEqual(file)
  })

  it.each(['3', '333', '+4', 'ab', '<b>'])(
    'rejects phone number hint %p',
    async (phoneNumberLastDigits) => {
      const {publicKey} = await generateKeyPair()
      const content = JSON.stringify({
        version: 1,
        publicKey,
        ciphertext: 'abcd',
        phoneNumberLastDigits,
      })
      expect(
        Either.isLeft(Schema.decodeEither(EncryptedBackupFileFromJson)(content))
      ).toBe(true)
    }
  )

  it('ignores extra phone numbers in a backup file', async () => {
    const backup = await makeBackup()
    const encoded = Schema.encodeSync(BackupFile)(backup)
    const json = JSON.stringify({
      ...encoded,
      session: {
        ...encoded.session,
        extraPhoneNumbers: [
          {
            phoneNumber: '+420777777777',
            hash: 'extra-hash',
          },
        ],
      },
    })

    const decoded = Schema.decodeUnknownSync(BackupFileFromJson)(json)

    expect(decoded).toEqual(backup)
    expect(decoded.session).not.toHaveProperty('extraPhoneNumbers')
  })

  it('fails with BackupFileWrongPinError for a wrong PIN', async () => {
    const keyPair = await generateKeyPair()
    const file = await Effect.runPromise(
      encryptBackupFile({
        backup: await makeBackup(),
        pin,
        publicKey: keyPair.publicKey,
      })
    )

    const result = await Effect.runPromise(
      Effect.either(
        decryptBackupFile({
          file,
          pin: Schema.decodeSync(BackupPin)('4321'),
          keyPair,
        })
      )
    )
    expect(result).toEqual(
      Either.left(expect.objectContaining({_tag: 'BackupFileWrongPinError'}))
    )
  })

  it('fails with BackupFileWrongPhoneNumberError for another key pair', async () => {
    const file = await Effect.runPromise(
      encryptBackupFile({
        backup: await makeBackup(),
        pin,
        publicKey: (await generateKeyPair()).publicKey,
      })
    )

    const result = await Effect.runPromise(
      Effect.either(
        decryptBackupFile({file, pin, keyPair: await generateKeyPair()})
      )
    )
    expect(result).toEqual(
      Either.left(
        expect.objectContaining({_tag: 'BackupFileWrongPhoneNumberError'})
      )
    )
  })

  it('fails with BackupFileCorruptedError for a malformed ciphertext', async () => {
    const keyPair = await generateKeyPair()
    const result = await Effect.runPromise(
      Effect.either(
        decryptBackupFile({
          file: {version: 1, publicKey: keyPair.publicKey, ciphertext: 'abcd'},
          pin,
          keyPair,
        })
      )
    )
    expect(result).toEqual(
      Either.left(expect.objectContaining({_tag: 'BackupFileCorruptedError'}))
    )
  })

  it.each([
    ['not json', 'definitely not json'],
    ['a plaintext backup', JSON.stringify({version: 1, masterSeed: '44'})],
    [
      'an unknown version',
      JSON.stringify({version: 2, publicKey: 'V2_PUB_x', ciphertext: ''}),
    ],
  ])('rejects %s as an encrypted backup', (_, content) => {
    expect(
      Either.isLeft(Schema.decodeEither(EncryptedBackupFileFromJson)(content))
    ).toBe(true)
  })

  it.each(['123', '12345', '12a4', ''])('rejects PIN %p', (value) => {
    expect(Schema.is(BackupPin)(value)).toBe(false)
  })
})
