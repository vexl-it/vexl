import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {PublicKeyV2} from '@vexl-next/cryptography'
import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Effect, flow, Schema} from 'effect'
import {
  createAccountHashesFragment,
  createAccountMainHashFragment,
} from '../../utils/createAccountHashesFragment'
import {createIsAllowedSharedContactHashFragment} from '../../utils/createIsAllowedSharedContactHashFragment'

export const FindCommonFriendsPaginatedParams = Schema.Struct({
  ownerHash: ServerHashedNumber,
  publicKeys: Schema.Array(PublicKeyPemBase64),
  publicKeysV2: Schema.Array(PublicKeyV2),
  userContactId: Schema.Int,
  limit: Schema.Int,
  publicImportCountThreshold: Schema.Int,
})
export type FindCommonFriendsPaginatedParams =
  typeof FindCommonFriendsPaginatedParams.Type

export const FindCommonFriendsPaginatedResult = Schema.Struct({
  publicKey: PublicKeyPemBase64,
  publicKeyV2: Schema.NullOr(PublicKeyV2),
  commonFriends: Schema.Array(ServerHashedNumber),
  verifiedFriends: Schema.Array(ServerHashedNumber),
  userContactId: Schema.NumberFromString,
})
export type FindCommonFriendsPaginatedResult =
  typeof FindCommonFriendsPaginatedResult.Type

export const createFindCommonFriendsByOwnerHashAndPublicKeysPaginated =
  Effect.gen(function* (_) {
    const sql = yield* _(PgClient.PgClient)

    const sharedNumberAccountHash = createAccountMainHashFragment({
      hashColumn: sql`imported_my_contact.hash_to`,
      sql,
    })

    const query = SqlSchema.findAll({
      Request: FindCommonFriendsPaginatedParams,
      Result: FindCommonFriendsPaginatedResult,
      execute: (hash) => sql`
        SELECT
          MAX(imported_my_contact.id) AS user_contact_id,
          other_side.public_key AS public_key,
          other_side.public_key_v2 AS public_key_v2,
          array_agg(DISTINCT imported_my_contact.hash_to) AS common_friends,
          COALESCE(
            array_agg(DISTINCT imported_my_contact.hash_to) FILTER (
              WHERE
                EXISTS (
                  SELECT
                    1
                  FROM
                    user_contact AS reverse_to_requester
                    INNER JOIN user_contact AS reverse_to_other ON reverse_to_other.hash_from = reverse_to_requester.hash_from
                  WHERE
                    reverse_to_requester.hash_from = ${sharedNumberAccountHash}
                    AND reverse_to_requester.hash_to = ANY (${createAccountHashesFragment(
          {mainHash: hash.ownerHash, sql}
        )})
                    AND reverse_to_other.hash_to = ANY (
                      ARRAY(
                        SELECT
                          other_side.hash
                        UNION ALL
                        SELECT
                          other_side_extra_number.hash
                        FROM
                          user_extra_number AS other_side_extra_number
                        WHERE
                          other_side_extra_number.user_id = other_side.id
                      )
                    )
                )
            ),
            ARRAY[]::VARCHAR[]
          ) AS verified_friends
        FROM
          user_contact AS my_contact
          INNER JOIN user_contact AS imported_my_contact ON my_contact.hash_to = imported_my_contact.hash_to
          INNER JOIN users AS other_side ON other_side.hash = imported_my_contact.hash_from
        WHERE
          ${sql.and([
          sql`my_contact.hash_from = ${hash.ownerHash}`,
          sql`imported_my_contact.id > ${hash.userContactId}`,
          sql.or([
            sql.in('other_side.public_key', hash.publicKeys),
            sql.in('other_side.public_key_v2', hash.publicKeysV2),
          ]),
          createIsAllowedSharedContactHashFragment({
            hashColumn: sql`my_contact.hash_to`,
            publicImportCountThreshold: hash.publicImportCountThreshold,
            sql,
          }),
        ])}
        GROUP BY
          other_side.public_key,
          other_side.public_key_v2
        ORDER BY
          MAX(imported_my_contact.id) ASC
        LIMIT
          ${hash.limit}
      `,
    })

    return flow(
      query,
      UnexpectedServerError.wrapErrors(
        'Error in findCommonFriendsByOwnerHashAndPublicKeyPaginated'
      ),
      Effect.withSpan('findCommonFriendsByOwnerHashAndPublicKeyPaginated query')
    )
  })
