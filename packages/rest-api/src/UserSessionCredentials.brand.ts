import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {EcdsaSignature} from '@vexl-next/generic-utils/src/effect-helpers/EcdsaSignature.brand'
import {Schema} from 'effect'
import {type RequestSigner} from './requestSignature'
import {VexlAuthHeader} from './VexlAuthHeader'

export const UserSessionCredentials = Schema.Struct({
  publicKey: PublicKeyPemBase64,
  hash: HashedPhoneNumber,
  signature: EcdsaSignature,
  vexlAuthHeader: Schema.optional(VexlAuthHeader),
})

export const UserSessionCredentialsV2 = Schema.Struct({
  publicKey: PublicKeyPemBase64,
  hash: HashedPhoneNumber,
  signature: EcdsaSignature,
  vexlAuthHeader: VexlAuthHeader,
})

export type UserSessionCredentials = typeof UserSessionCredentials.Type

export type GetUserSessionCredentials = () => UserSessionCredentials & {
  signRequest?: typeof RequestSigner.Service.sign
}
