import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {PublicKeyV2} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {CountryPrefix} from '@vexl-next/domain/src/general/CountryPrefix.brand'
import {VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {VersionCode} from '@vexl-next/domain/src/utility/VersionCode.brand'
import {Effect, flow, Schema} from 'effect'

export const UpdateRefreshUserParams = Schema.Struct({
  publicKey: PublicKeyPemBase64,
  hash: ServerHashedNumber,
  clientVersion: Schema.optionalWith(VersionCode, {as: 'Option'}),
  countryPrefix: Schema.optionalWith(CountryPrefix, {as: 'Option'}),
  appSource: Schema.optionalWith(Schema.String, {as: 'Option'}),
  vexlNotificationToken: Schema.optionalWith(VexlNotificationToken, {
    as: 'Option',
  }),
  refreshedAt: Schema.Date,
  publicKeyV2: Schema.optionalWith(PublicKeyV2, {as: 'Option'}),
  analyticsConsent: Schema.optionalWith(Schema.Boolean, {as: 'Option'}),
})
export type UpdateRefreshUserParams = typeof UpdateRefreshUserParams.Type

export const createUpdateRefreshUser = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)

  const query = SqlSchema.void({
    Request: UpdateRefreshUserParams,
    execute: (params) => sql`
      UPDATE users
      SET
        client_version = ${params.clientVersion ?? null},
        refreshed_at = ${params.refreshedAt},
        country_prefix = ${params.countryPrefix ?? null},
        app_source = ${params.appSource ?? null},
        vexl_notification_token = COALESCE(
          ${params.vexlNotificationToken ?? null},
          vexl_notification_token
        ),
        public_key_v2 = ${params.publicKeyV2 ?? null},
        analytics_consent = COALESCE(
          ${params.analyticsConsent ?? null},
          analytics_consent
        ),
        last_inactivity_notification_sent_at = NULL,
        number_of_inactivity_notifications_sent = 0
      WHERE
        public_key = ${params.publicKey}
        AND hash = ${params.hash}
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error in updateRefreshUser'),
    Effect.withSpan('updateRefreshUser query')
  )
})
