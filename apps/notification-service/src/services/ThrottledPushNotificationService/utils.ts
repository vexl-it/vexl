import {type VexlNotificationTokenSecret} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {
  type PostgresLock,
  withPostgresLock,
} from '@vexl-next/server-utils/src/withPostgresLock'

export const lockOnNotificationToken = (
  token: VexlNotificationTokenSecret
): PostgresLock => withPostgresLock(`notification-token-lock:${token}`)
