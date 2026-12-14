import {Array} from 'effect'
import {getDefaultStore} from 'jotai'
import {sessionDataOrDummyAtom} from '../state/session'
import {replaceAll} from './replaceAll'

export default function removeSensitiveData(string: string): string {
  const session = getDefaultStore().get(sessionDataOrDummyAtom)
  const toReplace: string[] = [
    session.sessionCredentials.signature,
    session.sessionCredentials.hash,
    session.sessionCredentials.publicKey,
    session.phoneNumber,
    session.privateKey.privateKeyPemBase64,
    session.keyPairV2.privateKey,
    session.masterSeed,
    ...Array.flatMap(session.extraPhoneNumbers ?? [], (one) => [
      one.phoneNumber,
      one.hash,
    ]),
  ].filter((one) => Boolean(one.trim()))

  const userName = session.realUserData?.userName

  if (userName) toReplace.push(userName)

  return replaceAll(string, toReplace, '[[stripped]]')
}
