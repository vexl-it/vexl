import {PgClient, PgMigrator} from '@effect/sql-pg'
import {loadMigrationsFromEffect} from '@vexl-next/server-utils/src/loadMigrationsFromEffect'
import {Effect, Layer, String} from 'effect'
import {databaseConfig} from '../configs'
import initialMigraiton from './migrations/0001_initial'
import remove_next_prefix_and_old_users_and_connections from './migrations/0002_remove_next_prefix_and_old_users_and_connections'
import make_version_in_users_table_nullable from './migrations/0003_make_version_in_users_table_nullable'
import add_initial_import_done_column_to_users_table from './migrations/0004_add_initial_import_done_column_to_users_table'
import add_unique_constraint_to_user_contact from './migrations/0005_add_unique_constraint_to_user_contact'
import add_country_prefix_to_users_table from './migrations/0006_add_country_prefix_to_users_table'
import add_table_for_clubs from './migrations/0007_add_table_for_clubs'
import add_expo_token_to_users_table from './migrations/0008_add_expo_token_to_users_table'
import add_table_for_challenges from './migrations/0009_add_table_for_challenges'
import club_member_rename_last_refreshed_at_to_timestamp from './migrations/0010_club_member_rename_last_refreshed_at_to_timestamp'
import add_club_column_inactive_and_to_be_deleted from './migrations/0011_add_club_column_inactive_and_to_be_deleted'
import add_club_column_report from './migrations/0012_add_club_column_report'
import create_club_offer_reported_info_table_and_add_index from './migrations/0013_create_club_offer_reported_info_table_and_add_index'
import add_club_column_report_limit from './migrations/0014_add_club_column_report_limit'
import add_table_club_reported_record from './migrations/0015_add_table_club_reported_record'
import remove_unused_tables from './migrations/0016_remove_unused_tables'
import add_app_source from './migrations/0017_add_app_source'
import add_vexl_notification_token_to_users_table_and_club_member_table from './migrations/0018_add_vexl_notification_token_to_users_table_and_club_member_table'
import add_public_key_v2_columns from './migrations/0019_add_public_key_v2_columns'
import drop_challenge_table from './migrations/0020_drop_challenge_table'
import add_public_key_v2_indexes from './migrations/0021_add_public_key_v2_indexes'
import backfill_refreshed_at_for_existing_users from './migrations/0022_backfill_refreshed_at_for_existing_users'
import add_user_contact_indexes_for_dashboard from './migrations/0023_add_user_contact_indexes_for_dashboard'
import drop_redundant_user_contact_indexes from './migrations/0024_drop_redundant_user_contact_indexes'
import bump_zero_club_report_limits from './migrations/0025_bump_zero_club_report_limits'
import add_club_made_inactive_reason from './migrations/0026_add_club_made_inactive_reason'
import add_club_member_count_change_table from './migrations/0027_add_club_member_count_change_table'
import remove_duplicate_users_by_hash_and_add_unique_constraint from './migrations/0028_remove_duplicate_users_by_hash_and_add_unique_constraint'
import dedupe_notification_tokens from './migrations/0029_dedupe_notification_tokens'
import add_inactivity_notification_tracking_to_users from './migrations/0030_add_inactivity_notification_tracking_to_users'
import cascade_delete_invitation_links_with_creator from './migrations/0031_cascade_delete_invitation_links_with_creator'
import add_login_session_id_to_users from './migrations/0032_add_login_session_id_to_users'
import drop_legacy_notification_token_columns from './migrations/0033_drop_legacy_notification_token_columns'
import add_banned_number_table from './migrations/0034_add_banned_number_table'
import add_analytics_consent_to_users from './migrations/0035_add_analytics_consent_to_users'
import add_user_extra_number_table from './migrations/0036_add_user_extra_number_table'
import retire_six_digit_club_invites from './migrations/0037_retire_six_digit_club_invites'

const migrations = [
  {
    id: 1,
    name: 'initial',
    migrationEffect: initialMigraiton,
  },
  {
    id: 2,
    name: 'remove_next_prefix_and_old_users_and_connections',
    migrationEffect: remove_next_prefix_and_old_users_and_connections,
  },
  {
    id: 3,
    name: 'make_version_in_users_table_nullable',
    migrationEffect: make_version_in_users_table_nullable,
  },
  {
    id: 4,
    name: 'add_initial_import_done_column_to_users_table',
    migrationEffect: add_initial_import_done_column_to_users_table,
  },
  {
    id: 5,
    name: 'add_unique_constraint_to_user_contact',
    migrationEffect: add_unique_constraint_to_user_contact,
  },
  {
    id: 6,
    name: 'add_country_prefix_to_users_table',
    migrationEffect: add_country_prefix_to_users_table,
  },
  {
    id: 7,
    name: 'add_table_for_clubs',
    migrationEffect: add_table_for_clubs,
  },
  {
    id: 8,
    name: 'add_expo_token_to_users_table',
    migrationEffect: add_expo_token_to_users_table,
  },
  {
    id: 9,
    name: 'add_table_for_challenges',
    migrationEffect: add_table_for_challenges,
  },
  {
    id: 10,
    name: 'club_member_rename_last_refreshed_at_to_timestamp',
    migrationEffect: club_member_rename_last_refreshed_at_to_timestamp,
  },
  {
    id: 11,
    name: 'add_club_column_inactive_and_to_be_deleted',
    migrationEffect: add_club_column_inactive_and_to_be_deleted,
  },
  {
    id: 12,
    name: 'add_club_column_report',
    migrationEffect: add_club_column_report,
  },
  {
    id: 13,
    name: 'create_club_offer_reported_info_table_and_add_index',
    migrationEffect: create_club_offer_reported_info_table_and_add_index,
  },
  {
    id: 14,
    name: 'add_club_column_report_limit',
    migrationEffect: add_club_column_report_limit,
  },
  {
    id: 15,
    name: 'add_table_club_reported_record',
    migrationEffect: add_table_club_reported_record,
  },
  {
    id: 16,
    name: 'remove_unused_tables',
    migrationEffect: remove_unused_tables,
  },
  {
    id: 17,
    name: 'add_app_source',
    migrationEffect: add_app_source,
  },
  {
    id: 18,
    name: 'add_vexl_notification_token_to_users_table_and_club_member_table',
    migrationEffect:
      add_vexl_notification_token_to_users_table_and_club_member_table,
  },
  {
    id: 19,
    name: 'add_public_key_v2_columns',
    migrationEffect: add_public_key_v2_columns,
  },
  {
    id: 20,
    name: 'drop_challenge_table',
    migrationEffect: drop_challenge_table,
  },
  {
    id: 21,
    name: 'add_public_key_v2_indexes',
    migrationEffect: add_public_key_v2_indexes,
  },
  {
    id: 22,
    name: 'backfill_refreshed_at_for_existing_users',
    migrationEffect: backfill_refreshed_at_for_existing_users,
  },
  {
    id: 23,
    name: 'add_user_contact_indexes_for_dashboard',
    migrationEffect: add_user_contact_indexes_for_dashboard,
  },
  {
    id: 24,
    name: 'drop_redundant_user_contact_indexes',
    migrationEffect: drop_redundant_user_contact_indexes,
  },
  {
    id: 25,
    name: 'bump_zero_club_report_limits',
    migrationEffect: bump_zero_club_report_limits,
  },
  {
    id: 26,
    name: 'add_club_made_inactive_reason',
    migrationEffect: add_club_made_inactive_reason,
  },
  {
    id: 27,
    name: 'add_club_member_count_change_table',
    migrationEffect: add_club_member_count_change_table,
  },
  {
    id: 28,
    name: 'remove_duplicate_users_by_hash_and_add_unique_constraint',
    migrationEffect: remove_duplicate_users_by_hash_and_add_unique_constraint,
  },
  {
    id: 29,
    name: 'dedupe_notification_tokens',
    migrationEffect: dedupe_notification_tokens,
  },
  {
    id: 30,
    name: 'add_inactivity_notification_tracking_to_users',
    migrationEffect: add_inactivity_notification_tracking_to_users,
  },
  {
    id: 31,
    name: 'cascade_delete_invitation_links_with_creator',
    migrationEffect: cascade_delete_invitation_links_with_creator,
  },
  {
    id: 32,
    name: 'add_login_session_id_to_users',
    migrationEffect: add_login_session_id_to_users,
  },
  {
    id: 33,
    name: 'drop_legacy_notification_token_columns',
    migrationEffect: drop_legacy_notification_token_columns,
  },
  {
    id: 34,
    name: 'add_banned_number_table',
    migrationEffect: add_banned_number_table,
  },
  {
    id: 35,
    name: 'add_analytics_consent_to_users',
    migrationEffect: add_analytics_consent_to_users,
  },
  {
    id: 36,
    name: 'add_user_extra_number_table',
    migrationEffect: add_user_extra_number_table,
  },
  {
    id: 37,
    name: 'retire_six_digit_club_invites',
    migrationEffect: retire_six_digit_club_invites,
  },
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
