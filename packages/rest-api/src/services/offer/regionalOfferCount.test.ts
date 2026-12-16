import {Schema} from 'effect'
import {ApproximateRegionalOfferCount} from './regionalOfferCount'

it.each([20, 30, 100])('lets the server publish a count of %s', (count) => {
  expect(Schema.is(ApproximateRegionalOfferCount)(count)).toBe(true)
})

it.each([0, 10, 19, 21, 29, 100.5])(
  'does not let the server publish a small or unrounded count of %s',
  (count) => {
    expect(Schema.is(ApproximateRegionalOfferCount)(count)).toBe(false)
  }
)
