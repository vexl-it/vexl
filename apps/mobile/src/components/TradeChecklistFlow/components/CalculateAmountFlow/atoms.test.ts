import {type ListingType} from '@vexl-next/domain/src/general/offers'
import {UnixMilliseconds0} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Effect} from 'effect'
import {createStore} from 'jotai'
import {updatesToBeSentAtom} from '../../../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import {calculatorStateAtom} from '../../../TradeCalculator/atoms'
import {syncDataWithChatStateActionAtom} from './atoms'

let mockListingType: ListingType | undefined

jest.mock('../../../../state/tradeChecklist/atoms/fromChatAtoms', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    originOfferAtom: atom(() => ({
      offerInfo: {publicPart: {listingType: mockListingType, feeAmount: -2.5}},
    })),
    tradeOrOriginOfferCurrencyAtom: atom('EUR'),
  }
})

jest.mock('../../../../state/currentBtcPriceAtoms', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    btcPriceDataAtom: atom({
      EUR: {btcPrice: {BTC: 100000}},
      USD: {btcPrice: {BTC: 200000}},
    }),
  }
})

jest.mock('../../../TradeCalculator/atoms', () => {
  const {atom} = jest.requireActual('jotai')
  const {initialCalculatorState} = jest.requireActual(
    '../../../TradeCalculator/helpers'
  )
  return {
    calculatorStateAtom: atom(initialCalculatorState),
    btcPriceForOfferWithStateAtom: atom({btcPrice: {BTC: 150000}}),
    refreshCurrentBtcPriceActionAtom: atom(null, () => async () => {}),
  }
})

jest.mock('../../atoms/updatesToBeSentAtom', () => ({}))
jest.mock('../../../../utils/localization/formattingLocaleAtom', () => ({}))
jest.mock('../../../GlobalDialog', () => ({}))

beforeEach(() => {
  mockListingType = 'BITCOIN'
})

test.each<[ListingType | undefined, number]>([
  [undefined, -2.5],
  ['BITCOIN', -2.5],
  ['PRODUCT', 0],
  ['OTHER', 0],
])(
  'initializes a new %s checklist at the applicable offer rate',
  async (type, expectedFee) => {
    mockListingType = type
    const store = createStore()
    await Effect.runPromise(
      store.set(syncDataWithChatStateActionAtom, undefined)
    )
    expect(store.get(calculatorStateAtom)).toMatchObject({
      feeAmount: expectedFee,
      premiumOrDiscountEnabled: expectedFee !== 0,
      fiatCurrency: 'EUR',
      btcInput: '',
      fiatInput: '',
    })
  }
)

test.each([0, undefined, 5])(
  'keeps a saved fee of %s and uses the saved currency',
  async (feeAmount) => {
    const store = createStore()
    const refresh = Effect.runPromise(
      store.set(syncDataWithChatStateActionAtom, {
        feeAmount,
        btcAmount: 0.01,
        currency: 'USD',
      })
    )
    const fee = feeAmount ?? 0
    expect(store.get(calculatorStateAtom)).toMatchObject({
      feeAmount: fee,
      premiumOrDiscountEnabled: fee !== 0,
      fiatCurrency: 'USD',
      fiatInput: String(2000 + 20 * fee),
    })
    store.set(calculatorStateAtom, (state) => ({...state, btcInput: '0.02'}))
    await refresh
    expect(store.get(calculatorStateAtom).btcInput).toBe('0.02')
  }
)

test('prefers a queued zero fee over the route fee and offer discount', async () => {
  const store = createStore()
  store.set(updatesToBeSentAtom, {
    amount: {feeAmount: 0, timestamp: UnixMilliseconds0},
  })
  await Effect.runPromise(
    store.set(syncDataWithChatStateActionAtom, {feeAmount: 3})
  )
  expect(store.get(calculatorStateAtom)).toMatchObject({
    feeAmount: 0,
    premiumOrDiscountEnabled: false,
  })
})

test('recovers a missing legacy fixed rate using the latest input', async () => {
  const store = createStore()
  const refresh = Effect.runPromise(
    store.set(syncDataWithChatStateActionAtom, {
      tradePriceType: 'frozen',
      currency: 'GBP',
      btcAmount: 0.01,
    })
  )
  expect(store.get(calculatorStateAtom).fiatInput).toBe('')
  store.set(calculatorStateAtom, (state) => ({...state, btcInput: '0.02'}))
  await refresh
  expect(store.get(calculatorStateAtom)).toMatchObject({
    btcInput: '0.02',
    fixedBtcPrice: 150000,
    fiatInput: '3000',
  })
})
