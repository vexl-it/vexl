import {type HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {
  type PostgresLock,
  withPostgresLock,
} from '@vexl-next/server-utils/src/withPostgresLock'
import {Array} from 'effect'

export const withUserActionLock = (
  ...hashes: readonly HashedPhoneNumber[]
): PostgresLock =>
  withPostgresLock(Array.map(hashes, (hash) => `userAction:${hash}`))
