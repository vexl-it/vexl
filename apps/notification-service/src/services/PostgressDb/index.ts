import {PgClient, PgMigrator} from '@effect/sql-pg'
import {databaseConfig} from '@vexl-next/server-utils/src/commonConfigs'
import {loadMigrationsFromEffect} from '@vexl-next/server-utils/src/loadMigrationsFromEffect'
import {repeatingTaskLeaseMigration} from '@vexl-next/server-utils/src/tryWithPostgresLease'
import {Effect, Layer, String} from 'effect/index'
import {createNotificationTokens} from './migrations/001_createNotificationTokens'
import {addClientPrefix} from './migrations/002_addClientPrefix'
import {addSystemAndMarketingVexlTokens} from './migrations/003_addSystemAndMarketingVexlTokens'
import {createPendingBatchedNotifications} from './migrations/004_createPendingBatchedNotifications'
import {deduplicateExpoNotificationTokens} from './migrations/005_deduplicateExpoNotificationTokens'
import {addBackgroundSocketEnabled} from './migrations/006_addBackgroundSocketEnabled'

const migrations = [
  {
    id: 1,
    name: 'create_notification_tokens',
    migrationEffect: createNotificationTokens,
  },
  {
    id: 2,
    name: 'add_client_prefix',
    migrationEffect: addClientPrefix,
  },
  {
    id: 3,
    name: 'add_system_and_marketing_vexl_tokens',
    migrationEffect: addSystemAndMarketingVexlTokens,
  },
  {
    id: 4,
    name: 'create_pending_batched_notifications',
    migrationEffect: createPendingBatchedNotifications,
  },
  {
    id: 5,
    name: 'deduplicate_expo_notification_tokens',
    migrationEffect: deduplicateExpoNotificationTokens,
  },
  {
    id: 6,
    name: 'add_background_socket_enabled',
    migrationEffect: addBackgroundSocketEnabled,
  },
  repeatingTaskLeaseMigration(7),
] as const

const SqlLive = databaseConfig.pipe(
  Effect.map((config) =>
    PgClient.layer({
      ...config,
      transformQueryNames: String.camelToSnake,
      transformResultNames: String.snakeToCamel,
    })
  ),
  Layer.unwrapEffect
)

const MigratorLive = PgMigrator.layer({
  loader: loadMigrationsFromEffect(migrations),
}).pipe(Layer.provide(SqlLive))

export const PosgressDbLive = Layer.mergeAll(SqlLive, MigratorLive)
