import {MIN_REGIONAL_OFFER_COUNT} from '@vexl-next/rest-api/src/services/offer/regionalOfferCount'
import {Array} from 'effect'
import {
  getCountries,
  getCountryCallingCode,
  type CountryCode,
} from 'libphonenumber-js'

export type ReachBannerPage = 'offers' | 'network' | 'reach'

export function getReachBannerPages({
  reach,
  countryOffers,
  offersSeen,
}: {
  readonly reach: number
  readonly countryOffers: number
  readonly offersSeen: number
}): ReachBannerPage[] {
  const offers: ReachBannerPage[] =
    countryOffers >= MIN_REGIONAL_OFFER_COUNT && offersSeen < countryOffers / 2
      ? ['offers']
      : []
  return reach <= 100
    ? ['network', ...offers, 'reach']
    : [...offers, 'network', 'reach']
}

export function getActiveReachBannerPage({
  reach,
  pages,
  chosenPage,
}: {
  readonly reach: number
  readonly pages: readonly ReachBannerPage[]
  readonly chosenPage: ReachBannerPage | undefined
}): ReachBannerPage {
  if (chosenPage !== undefined && Array.contains(pages, chosenPage))
    return chosenPage
  return reach <= 100
    ? 'network'
    : Array.contains(pages, 'offers')
      ? 'offers'
      : 'reach'
}

export function getCountryForPrefix(prefix: number): CountryCode | undefined {
  const countries = Array.filter(
    getCountries(),
    (country) => Number(getCountryCallingCode(country)) === prefix
  )
  return countries.length === 1 ? countries[0] : undefined
}
