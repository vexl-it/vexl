import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Effect, flow, Schema} from 'effect'
import {createAccountHashesFragment} from '../../utils/createAccountHashesFragment'

export const FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashParams =
  Schema.Struct({
    userHash: ServerHashedNumber,
    importedHashes: Schema.Array(ServerHashedNumber),
    // Narrows "saved the user" from any number of the account to this one
    savedNumber: Schema.optional(ServerHashedNumber),
  })
export type FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashParams =
  typeof FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashParams.Type

export const FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashResult =
  Schema.Struct({
    vexlNotificationToken: VexlNotificationToken,
  })
export type FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashResult =
  typeof FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashResult.Type

export const createFindVexlNotificationTokensOfUsersWhoDirectlyImportedHash =
  Effect.gen(function* (_) {
    const sql = yield* _(PgClient.PgClient)

    const query = SqlSchema.findAll({
      Request: FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashParams,
      Result: FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashResult,
      execute: (params) => sql`
        SELECT DISTINCT
          friend.vexl_notification_token
        FROM
          user_contact
          INNER JOIN users friend ON friend.hash = user_contact.hash_from
          CROSS JOIN (
            SELECT
              ${params.importedHashes}::VARCHAR[] AS hashes
          ) imported
        WHERE
          ${params.savedNumber === undefined
          ? sql`
              user_contact.hash_to = ANY (${createAccountHashesFragment({
                mainHash: params.userHash,
                sql,
              })})
            `
          : sql`user_contact.hash_to = ${params.savedNumber}`}
          AND friend.vexl_notification_token IS NOT NULL
          AND friend.hash != ${params.userHash}
          AND (
            friend.hash = ANY (imported.hashes)
            OR EXISTS (
              SELECT
                1
              FROM
                user_extra_number
              WHERE
                user_extra_number.user_id = friend.id
                AND user_extra_number.hash = ANY (imported.hashes)
            )
          )
      `,
    })

    return flow(
      (
        params: FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashParams
      ) =>
        params.importedHashes.length === 0 ? Effect.succeed([]) : query(params),
      UnexpectedServerError.wrapErrors(
        'Error in findVexlNotificationTokensOfUsersWhoDirectlyImportedHash'
      ),
      Effect.withSpan(
        'findVexlNotificationTokensOfUsersWhoDirectlyImportedHash query'
      )
    )
  })
