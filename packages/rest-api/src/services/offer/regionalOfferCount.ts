import {Schema} from 'effect'

export const MIN_REGIONAL_OFFER_COUNT = 20
export const REGIONAL_OFFER_COUNT_STEP = 10

export const ApproximateRegionalOfferCount = Schema.Int.pipe(
  Schema.greaterThanOrEqualTo(MIN_REGIONAL_OFFER_COUNT),
  Schema.multipleOf(REGIONAL_OFFER_COUNT_STEP)
)

export const GetRegionalOfferCountResponse = Schema.Struct({
  // 0 when the region is unknown or has too few offers to publish.
  count: Schema.NonNegativeInt,
})
export type GetRegionalOfferCountResponse =
  typeof GetRegionalOfferCountResponse.Type
