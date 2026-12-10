import {KeyHolder} from '@vexl-next/cryptography'
import {Schema} from 'effect'
import {
  isSessionV2,
  sanityCheckSessionV2,
  Session,
  type SessionV2,
} from './Session.brand'

const privateKey = KeyHolder.generatePrivateKey()
const publicKeyV2 = 'V2_PUB_p6FxgibooVetxEQ0EcrVLVJCvJq0cmeNnENs00Y9Z3U'

const mainHash = 'main-hash'

const encodedSession = {
  version: 1,
  phoneNumber: '+420733733733',
  sessionCredentials: {
    publicKey: privateKey.publicKeyPemBase64,
    hash: mainHash,
    signature: `signature-${mainHash}`,
    vexlAuthHeader: `VexlAuth ${Buffer.from(
      JSON.stringify({pk: publicKeyV2, hash: mainHash})
    ).toString('base64')}.CBSig-signature`,
  },
  privateKey,
  keyPairV2: {
    publicKey: publicKeyV2,
    privateKey:
      'V2_PRIV_dIFCw3_09AW5Xaz7EADTRKE5SbJrBjCozIX12oGb-8inoXGCJuihV63ERDQRytUtUkK8mrRyZ42cQ2zTRj1ndQ',
  },
  masterSeed: '00'.repeat(32),
  loginSessionId: '00000000-0000-4000-8000-000000000000',
}

const decodeSessionV2 = (encoded: unknown): SessionV2 => {
  const session = Schema.decodeUnknownSync(Session)(encoded)
  if (!isSessionV2(session)) throw new Error('Expected SessionV2')
  return session
}

const extraPhoneNumber = {phoneNumber: '+420777777777', hash: 'extra-hash'}

it('decodes a session stored before extra phone numbers existed', () => {
  const session = decodeSessionV2(encodedSession)

  expect(session.extraPhoneNumbers).toBeUndefined()
  expect(sanityCheckSessionV2(session)).toBe(true)
})

it('keeps extra phone numbers through storage encoding', () => {
  const session = decodeSessionV2({
    ...encodedSession,
    extraPhoneNumbers: [extraPhoneNumber],
  })

  const reloaded = decodeSessionV2(
    Schema.decodeUnknownSync(Schema.parseJson())(
      Schema.encodeSync(Schema.parseJson(Session))(session)
    )
  )

  expect(reloaded.extraPhoneNumbers).toEqual([extraPhoneNumber])
  expect(sanityCheckSessionV2(reloaded)).toBe(true)
})
