import {PgClient, PgMigrator} from '@effect/sql-pg'
import {loadMigrationsFromEffect} from '@vexl-next/server-utils/src/loadMigrationsFromEffect'
import {repeatingTaskLeaseMigration} from '@vexl-next/server-utils/src/tryWithPostgresLease'
import {Effect, Layer, String} from 'effect'
import {databaseConfig} from '../configs'
import initialMigraiton from './migrations/0001_initial'
import removeUnusedTables from './migrations/0002_remove_unused_tables'
import addPublicKeyV2ToUsers from './migrations/0003_add_public_key_v2_to_users'

const migrations = [
  {
    id: 1,
    name: 'initial',
    migrationEffect: initialMigraiton,
  },
  {
    id: 2,
    name: 'remove_unused_tables',
    migrationEffect: removeUnusedTables,
  },
  {
    id: 3,
    name: 'add_public_key_v2_to_users',
    migrationEffect: addPublicKeyV2ToUsers,
  },
  repeatingTaskLeaseMigration(4),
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

const DbLayer = Layer.mergeAll(SqlLive, MigratorLive)
export default DbLayer
