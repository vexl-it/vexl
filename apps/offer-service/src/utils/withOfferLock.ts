import {
  type NoteAdminId,
  type NoteRepostId,
} from '@vexl-next/domain/src/general/notes'
import {type OfferAdminId} from '@vexl-next/domain/src/general/offers'
import {CurrentSecurity} from '@vexl-next/rest-api/src/apiSecurity'
import {
  type PostgresLock,
  withPostgresLock,
} from '@vexl-next/server-utils/src/withPostgresLock'
import {Array, Effect} from 'effect'

export const withOfferAdminActionLock = (
  ...ids: readonly OfferAdminId[]
): PostgresLock =>
  withPostgresLock(Array.map(ids, (id) => `offerAdminAction:${id}`))

export const withNoteAdminActionLock = (
  ...ids: readonly NoteAdminId[]
): PostgresLock =>
  withPostgresLock(Array.map(ids, (id) => `noteAdminAction:${id}`))

export const withNoteRepostActionLock = (
  ...ids: readonly NoteRepostId[]
): PostgresLock =>
  withPostgresLock(Array.map(ids, (id) => `noteRepostAction:${id}`))

export const withReportLock =
  (kind: 'offer' | 'note'): PostgresLock<CurrentSecurity> =>
  (program) =>
    Effect.flatMap(CurrentSecurity, ({publicKey}) =>
      program.pipe(withPostgresLock(`report:${kind}:${publicKey}`))
    )
