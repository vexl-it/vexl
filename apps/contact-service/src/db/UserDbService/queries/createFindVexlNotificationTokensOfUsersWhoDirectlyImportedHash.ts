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
          (
            SELECT
              id
            FROM
              users
            WHERE
              ${sql.in('hash', params.importedHashes)}
            UNION
            SELECT
              user_id
            FROM
              user_extra_number
            WHERE
              ${sql.in('hash', params.importedHashes)}
          ) imported_account
          INNER JOIN users friend ON friend.id = imported_account.id
        WHERE
          friend.vexl_notification_token IS NOT NULL
          AND friend.hash != ${params.userHash}
          AND EXISTS (
            SELECT
              1
            FROM
              user_contact
            WHERE
              user_contact.hash_from = friend.hash
              AND user_contact.hash_to = ANY (${params.savedNumber === undefined
          ? createAccountHashesFragment({
              mainHash: params.userHash,
              sql,
            })
          : sql`ARRAY[${params.savedNumber}::VARCHAR]`})
          )
      `,
    })

    return flow(
      query,
      UnexpectedServerError.wrapErrors(
        'Error in findVexlNotificationTokensOfUsersWhoDirectlyImportedHash'
      ),
      Effect.withSpan(
        'findVexlNotificationTokensOfUsersWhoDirectlyImportedHash query'
      )
    )
  })
