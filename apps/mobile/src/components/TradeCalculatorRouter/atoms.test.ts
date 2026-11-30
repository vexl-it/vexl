import {createStore} from 'jotai'
import {calculatorStateAtom} from '../TradeCalculator/atoms'
import {initialCalculatorState} from '../TradeCalculator/helpers'
import {offerTypeAtom, resetTradeCalculatorStateActionAtom} from './atoms'

jest.mock('../../utils/preferences', () => {
  const {atom} = jest.requireActual('jotai')
  return {defaultCurrencyAtom: atom('CZK')}
})

jest.mock('../TradeCalculator/atoms', () => {
  const {atom} = jest.requireActual('jotai')
  const {initialCalculatorState} = jest.requireActual(
    '../TradeCalculator/helpers'
  )
  return {
    calculatorStateAtom: atom(initialCalculatorState),
    refreshCurrentBtcPriceActionAtom: atom(null, () => async () => {}),
  }
})

test('opens with the offer terms and preserves input typed during refresh', async () => {
  const store = createStore()
  store.set(calculatorStateAtom, {
    ...initialCalculatorState,
    btcInput: '1',
    fiatInput: '75000',
    fixedBtcPrice: 75000,
    priceSource: 'custom',
  })
  const refresh = store.set(resetTradeCalculatorStateActionAtom, {
    currency: 'EUR',
    feeAmount: 2.5,
    offerType: 'BUY',
  })
  expect(store.get(calculatorStateAtom)).toEqual({
    ...initialCalculatorState,
    feeAmount: 2.5,
    fiatCurrency: 'EUR',
    premiumOrDiscountEnabled: true,
  })
  expect(store.get(offerTypeAtom)).toBe('BUY')
  store.set(calculatorStateAtom, (state) => ({...state, btcInput: '0.01'}))
  await refresh
  expect(store.get(calculatorStateAtom).btcInput).toBe('0.01')

  await store.set(resetTradeCalculatorStateActionAtom, undefined)
  expect(store.get(calculatorStateAtom)).toEqual({
    ...initialCalculatorState,
    fiatCurrency: 'CZK',
  })
  expect(store.get(offerTypeAtom)).toBe('SELL')
})
