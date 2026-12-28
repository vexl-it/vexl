import {PgClient, PgMigrator} from '@effect/sql-pg'
import {loadMigrationsFromEffect} from '@vexl-next/server-utils/src/loadMigrationsFromEffect'
import {Effect, Layer, String} from 'effect'
import {databaseConfig} from '../configs'
import initialMigration from './migrations/0001_initial'
import cmsMigration from './migrations/0002_cms'
import importWebflowSnapshotMigration from './migrations/0003_importWebflowSnapshot'
import legalDocumentsMigration from './migrations/0004_legalDocuments'
import importLegalDocumentsSnapshotMigration from './migrations/0005_importLegalDocumentsSnapshot'
import legalDocumentsBannerMigration from './migrations/0006_legalDocumentsBanner'
import eventDetailsMigration from './migrations/0007_eventDetails'

const migrations = [
  {
    id: 1,
    name: 'initial',
    migrationEffect: initialMigration,
  },
  {
    id: 2,
    name: 'cms',
    migrationEffect: cmsMigration,
  },
  {
    id: 3,
    name: 'importWebflowSnapshot',
    migrationEffect: importWebflowSnapshotMigration,
  },
  {
    id: 4,
    name: 'legalDocuments',
    migrationEffect: legalDocumentsMigration,
  },
  {
    id: 5,
    name: 'importLegalDocumentsSnapshot',
    migrationEffect: importLegalDocumentsSnapshotMigration,
  },
  {
    id: 6,
    name: 'legalDocumentsBanner',
    migrationEffect: legalDocumentsBannerMigration,
  },
  {
    id: 7,
    name: 'eventDetails',
    migrationEffect: eventDetailsMigration,
  },
]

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
