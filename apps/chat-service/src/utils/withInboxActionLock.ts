import {type PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {
  type PostgresLock,
  withPostgresLock,
} from '@vexl-next/server-utils/src/withPostgresLock'
import {Array, Effect} from 'effect'

export const withInboxActionLock = (
  ...publicKeys: readonly PublicKeyPemBase64[]
): PostgresLock =>
  withPostgresLock(Array.map(publicKeys, (key) => `inboxAction:${key}`))

export const withInboxActionFromSecurityLock =
  (
    ...otherKeys: readonly PublicKeyPemBase64[]
  ): PostgresLock<CurrentSecurity> =>
  (program) =>
    Effect.flatMap(CurrentSecurity, ({publicKey}) =>
      program.pipe(withInboxActionLock(publicKey, ...otherKeys))
    )
