import {
  getActiveReachBannerPage,
  getCountryForPrefix,
  getReachBannerPages,
} from './reachBannerPages'

it.each([
  [100, 50, 24, ['network', 'offers', 'reach'], 'network'],
  [101, 50, 24, ['offers', 'network', 'reach'], 'offers'],
  [101, 50, 25, ['network', 'reach'], 'reach'],
  [101, 20, 0, ['offers', 'network', 'reach'], 'offers'],
  [101, 20, 9, ['offers', 'network', 'reach'], 'offers'],
  [101, 20, 10, ['network', 'reach'], 'reach'],
  [101, 19, 0, ['network', 'reach'], 'reach'],
  [0, 0, 0, ['network', 'reach'], 'network'],
  [101, 0, 0, ['network', 'reach'], 'reach'],
  [101, 50, 100, ['network', 'reach'], 'reach'],
])(
  'chooses pages at reach/count thresholds (%s, %s, %s)',
  (reach, countryOffers, offersSeen, expectedPages, expectedOpening) => {
    const pages = getReachBannerPages({reach, countryOffers, offersSeen})
    expect(pages).toEqual(expectedPages)
    expect(
      getActiveReachBannerPage({reach, pages, chosenPage: undefined})
    ).toBe(expectedOpening)
  }
)

it('keeps a page the user swiped to when the offers page joins', () => {
  expect(
    getActiveReachBannerPage({
      reach: 101,
      pages: ['offers', 'network', 'reach'],
      chosenPage: 'network',
    })
  ).toBe('network')
})

it('only names a country for an unambiguous calling prefix', () => {
  expect(getCountryForPrefix(420)).toBe('CZ')
  expect(getCountryForPrefix(1)).toBeUndefined()
  expect(getCountryForPrefix(7)).toBeUndefined()
  expect(getCountryForPrefix(599)).toBeUndefined()
})
