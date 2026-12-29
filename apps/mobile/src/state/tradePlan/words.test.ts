import {draftOptions} from './draft'
import {parsePlan} from './parse'
import {type PlanValues} from './plan'
import {missingInWords} from './words'

const now = new Date(2027, 0, 4, 10, 20).getTime()
const when = draftOptions(
  {days: ['2027-01-05'], time: {from: 17 * 60, to: 17 * 60}},
  now
)
// 6,000 Kč with the premium
const amount: PlanValues['amount'] = {
  btcAmount: 0.0053,
  btcPrice: 1_100_000,
  currency: 'CZK',
  feeAmount: 3,
  fiatAmount: 5825,
  tradePriceType: 'live',
}

it.each([
  ['tomorrow 5 pm, 6000 Kč?', {}],
  ['5 pm, 6000 Kč', {when}],
  ['tomorrow 5 pm, 5000 Kč', {amount}],
  ['tomorrow 6 pm', {when, amount}],
  ['', {when, amount}],
])('knows what "%s" does not say', (text, missing) => {
  const words = parsePlan(text, {
    now,
    languages: ['en'],
    currency: 'CZK',
    places: [],
  })
  expect(missingInWords({when, amount}, words, [], now)).toEqual(missing)
})
