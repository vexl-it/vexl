import {SqlSchema} from '@effect/sql'
import {PgClient} from '@effect/sql-pg'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {CountryPrefix} from '@vexl-next/domain/src/general/CountryPrefix.brand'
import {
  ApproximateRegionalOfferCount,
  MIN_REGIONAL_OFFER_COUNT,
  REGIONAL_OFFER_COUNT_STEP,
} from '@vexl-next/rest-api/src/services/offer/regionalOfferCount'
import {Effect, flow, Schema} from 'effect'
import {
  expirationPeriodDaysConfig,
  offerReportFilterConfig,
} from '../../../configs'
import {offerNotExpired, offerNotFlagged} from '../utils'

export const RegionalOfferCount = Schema.Struct({
  countryPrefix: CountryPrefix,
  count: ApproximateRegionalOfferCount,
})
export type RegionalOfferCount = typeof RegionalOfferCount.Type

export const createQueryActiveOffersPerCountry = Effect.gen(function* (_) {
  const sql = yield* _(PgClient.PgClient)
  const expirationPeriodDays = yield* _(expirationPeriodDaysConfig)
  const offerReportFilter = yield* _(offerReportFilterConfig)

  const query = SqlSchema.findAll({
    Request: Schema.Void,
    Result: RegionalOfferCount,
    execute: () => sql`
      SELECT
        country_prefix,
        (
          COUNT(*) / ${REGIONAL_OFFER_COUNT_STEP} * ${REGIONAL_OFFER_COUNT_STEP}
        )::integer AS count
      FROM
        offer_public
      WHERE
        ${sql.and([
        sql`country_prefix IS NOT NULL`,
        offerNotExpired(sql, expirationPeriodDays),
        offerNotFlagged(sql, offerReportFilter),
      ])}
      GROUP BY
        country_prefix
      HAVING
        COUNT(*) >= ${MIN_REGIONAL_OFFER_COUNT}
    `,
  })

  return flow(
    query,
    UnexpectedServerError.wrapErrors('Error querying active offers per country')
  )
})
