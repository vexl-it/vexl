import {Schema} from 'effect'
import {
  isSessionV2,
  sanityCheckSessionV2,
  Session,
  type SessionV2,
} from './Session.brand'

const encodedSession = {
  version: 1,
  phoneNumber: '+12025550142',
  sessionCredentials: {
    publicKey: 'public',
    hash: 'main-hash',
    signature: 'signature',
    vexlAuthHeader:
      'VexlAuth eyJwayI6IlYyX1BVQl9maXh0dXJlIiwiaGFzaCI6Im1haW4taGFzaCJ9.CBSig-signature',
  },
  privateKey: {publicKeyPemBase64: 'public', privateKeyPemBase64: 'private'},
  keyPairV2: {publicKey: 'V2_PUB_fixture', privateKey: 'V2_PRIV_fixture'},
  masterSeed: '00'.repeat(32),
  loginSessionId: '00000000-0000-4000-8000-000000000000',
}

const sessionJson = Schema.parseJson(Session)
const decodeSessionV2 = (json: string): SessionV2 => {
  const session = Schema.decodeSync(sessionJson)(json)
  if (!isSessionV2(session)) throw new Error('Expected SessionV2')
  return session
}

const extraPhoneNumber = {phoneNumber: '+12025550143', hash: 'extra-hash'}

it('decodes a session stored before extra phone numbers existed', () => {
  const session = decodeSessionV2(JSON.stringify(encodedSession))

  expect(session.extraPhoneNumbers).toBeUndefined()
  expect(session.isLiquidityProvider).toBe(false)
  expect(sanityCheckSessionV2(session)).toBe(true)
})

it('keeps extra phone numbers through storage encoding', () => {
  const stored = {
    ...encodedSession,
    extraPhoneNumbers: [extraPhoneNumber],
  }
  const session = decodeSessionV2(JSON.stringify(stored))

  const json = Schema.encodeSync(sessionJson)(session)
  expect(JSON.parse(json)).toEqual({...stored, isLiquidityProvider: false})
  const reloaded = decodeSessionV2(json)

  expect(reloaded.extraPhoneNumbers).toEqual([extraPhoneNumber])
  expect(sanityCheckSessionV2(reloaded)).toBe(true)
})
