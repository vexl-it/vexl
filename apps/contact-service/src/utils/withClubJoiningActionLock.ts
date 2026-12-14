import {type ClubUuid} from '@vexl-next/domain/src/general/clubs'
import {
  type PostgresLock,
  withPostgresLock,
} from '@vexl-next/server-utils/src/withPostgresLock'

export const withClubJoiningActionLock = (clubUuid: ClubUuid): PostgresLock =>
  withPostgresLock(`clubJoin:${clubUuid}`)
