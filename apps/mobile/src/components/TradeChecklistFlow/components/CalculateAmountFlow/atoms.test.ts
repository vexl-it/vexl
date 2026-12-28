import {type CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {type ListingType} from '@vexl-next/domain/src/general/offers'
import {type AmountData} from '@vexl-next/domain/src/general/tradeChecklist'
import {UnixMilliseconds0} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Option} from 'effect'
import {atom, createStore} from 'jotai'
import {dummyChatWithMessages} from '../../../../state/chat/domain'
import {btcPriceDataAtom} from '../../../../state/currentBtcPriceAtoms'
import {parentChatAtomAtom} from '../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {updatesToBeSentAtom} from '../../../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import {
  amountInputsSwappedAtom,
  calculateBtcValueOnFiatAmountChangeActionAtom,
  calculateFiatValueOnBtcAmountChangeActionAtom,
  ownPriceAtom,
  ownPriceSaveButtonDisabledAtom,
  saveYourPriceActionAtom,
  switchBtcOrSatValueActionAtom,
} from '../../../TradeCalculator/atoms'
import {calculateCalculatorBreakdown} from '../../../TradeCalculator/helpers'
import {
  activeCalculatorSessionAtom,
  calculatorStateAtom,
  refreshCurrentBtcPriceActionAtom,
  setFormDataBasedOnBtcPriceTypeActionAtom,
  updateFiatCurrencyActionAtom,
} from '../../../TradeCalculator/prices'
import {resetTradeCalculatorStateActionAtom} from '../../../TradeCalculatorRouter/atoms'
import {
  saveButtonDisabledAtom,
  saveLocalCalculatedAmountDataStateToMainStateActionAtom,
  syncDataWithChatStateActionAtom,
} from './atoms'

let mockListingType: ListingType | undefined
const mockShowDialog = jest.fn()
const mockFetchRate = jest.fn<Promise<number>, [CurrencyCode]>()

jest.mock('@react-native-clipboard/clipboard', () => ({}))
jest.mock('../../../../utils/reportError', () => ({
  __esModule: true,
  default: jest.fn(),
}))
jest.mock('../../../../api', () => {
  const {Effect, Option} = jest.requireActual('effect')
  const {atom} = jest.requireActual('jotai')
  return {
    apiAtom: atom({
      btcExchangeRate: {
        getExchangeRate: ({query}: {query: {currency: CurrencyCode}}) =>
          Effect.tryPromise(async () => ({
            BTC: await mockFetchRate(query.currency),
            lastUpdatedAt: Option.none(),
          })),
      },
    }),
  }
})
jest.mock('../../../../utils/atomUtils/atomWithParsedMmkvStorage', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    atomWithParsedMmkvStorage: (_key: string, value: unknown) => atom(value),
  }
})
jest.mock('../../../../utils/preferences', () => {
  const {atom} = jest.requireActual('jotai')
  return {defaultCurrencyAtom: atom('CZK')}
})
jest.mock('../../../../state/tradeChecklist/atoms/fromChatAtoms', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    parentChatAtomAtom: atom(atom({})),
    originOfferAtom: atom(() => ({
      offerInfo: {publicPart: {listingType: mockListingType, feeAmount: -2.5}},
    })),
    tradeOrOriginOfferCurrencyAtom: atom('EUR'),
    tradeChecklistDataAtom: atom({}),
    tradeChecklistAmountDataAtom: atom({}),
  }
})
jest.mock(
  '../../../../state/chat/atoms/sendTradeChecklistUpdateActionAtom',
  () => ({})
)
jest.mock('../DateAndTimeFlow/atoms', () => ({}))
jest.mock('../../../LoadingOverlayProvider', () => ({}))
jest.mock(
  '../../../TradeCalculator/components/TradePriceTypeDialogContent',
  () => ({})
)
jest.mock('../../../../utils/localization/formattingLocaleAtom', () => {
  const {atom} = jest.requireActual('jotai')
  return {formattingLocaleAtom: atom('en')}
})
jest.mock('../../../../utils/localization/I18nProvider', () => {
  const {atom} = jest.requireActual('jotai')
  return {translationAtom: atom({t: (key: string) => key})}
})
jest.mock('../../../GlobalDialog', () => {
  const {Effect} = jest.requireActual('effect')
  const {atom} = jest.requireActual('jotai')
  return {
    globalDialogAtom: atom(
      null,
      (_get: unknown, _set: unknown, dialog: unknown) => {
        mockShowDialog(dialog)
        return Effect.succeed(true)
      }
    ),
  }
})

const rates = {EUR: 100_000, USD: 200_000, GBP: 150_000, CZK: 2_500_000}
function cachedStore(): ReturnType<typeof createStore> {
  const store = createStore()
  store.set(btcPriceDataAtom, {
    EUR: {
      state: 'loading',
      btcPrice: {BTC: rates.EUR, lastUpdatedAt: Option.none()},
    },
    USD: {
      state: 'loading',
      btcPrice: {BTC: rates.USD, lastUpdatedAt: Option.none()},
    },
  })
  return store
}
function holdRate(currency: CurrencyCode): () => void {
  let release = (): void => {}
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  mockFetchRate.mockImplementation(async (code) => {
    if (code === currency) await hold
    return code === currency ? 150_000 : 100_000
  })
  return release
}

beforeEach(() => {
  mockListingType = 'BITCOIN'
  mockShowDialog.mockClear()
  mockFetchRate
    .mockReset()
    .mockImplementation(
      async (code) =>
        rates[code === 'GBP' || code === 'CZK' || code === 'USD' ? code : 'EUR']
    )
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
    const store = cachedStore()
    await store.set(syncDataWithChatStateActionAtom, undefined)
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
  'keeps saved fee %s and currency during refresh',
  async (feeAmount) => {
    const store = cachedStore()
    const pending = store.set(syncDataWithChatStateActionAtom, {
      feeAmount,
      btcAmount: 0.01,
      currency: 'USD',
    })
    expect(store.get(calculatorStateAtom)).toMatchObject({
      feeAmount: feeAmount ?? 0,
      fiatCurrency: 'USD',
      fiatInput: String(2000 + 20 * (feeAmount ?? 0)),
    })
    store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0.02')
    await pending
    expect(store.get(calculatorStateAtom).btcInput).toBe('0.02')
  }
)

test.each(['saved', 'queued', 'empty'])(
  'late A refresh preserves the %s B calculator and only B can queue an amount',
  async (entry) => {
    const release = holdRate('GBP')
    const store = cachedStore()
    const a = store.set(syncDataWithChatStateActionAtom, {
      feeAmount: 7,
      btcAmount: 0.03,
      currency: 'GBP',
      tradePriceType: 'frozen',
    })
    const oldSession = store.get(activeCalculatorSessionAtom)
    store.set(parentChatAtomAtom, atom(dummyChatWithMessages))
    const b: AmountData = {feeAmount: 0, btcAmount: 0.01, currency: 'USD'}
    if (entry === 'queued')
      store.set(updatesToBeSentAtom, {
        amount: {...b, timestamp: UnixMilliseconds0},
      })
    await store.set(
      syncDataWithChatStateActionAtom,
      entry === 'saved' ? b : undefined
    )
    const expected =
      entry === 'empty'
        ? {fiatCurrency: 'EUR', feeAmount: -2.5, btcInput: '', fiatInput: ''}
        : {
            fiatCurrency: 'USD',
            feeAmount: 0,
            btcInput: '0.01',
            fiatInput: '1000',
          }
    expect(store.get(calculatorStateAtom)).toMatchObject(expected)
    if (entry !== 'empty')
      store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0.012')
    const edited = store.get(calculatorStateAtom)
    release()
    await a
    expect(store.get(calculatorStateAtom)).toBe(edited)
    expect(
      await store.set(
        saveLocalCalculatedAmountDataStateToMainStateActionAtom,
        oldSession
      )()
    ).toBe(false)
    const saved = await store.set(
      saveLocalCalculatedAmountDataStateToMainStateActionAtom,
      store.get(activeCalculatorSessionAtom)
    )()
    if (entry === 'empty') {
      expect(saved).toBe(false)
      expect(store.get(updatesToBeSentAtom).amount).toBeUndefined()
    } else {
      expect(saved).toBe(true)
      expect(store.get(updatesToBeSentAtom).amount).toMatchObject({
        btcAmount: 0.012,
        fiatAmount: 1200,
        currency: 'USD',
        feeAmount: 0,
        btcPrice: 100000,
      })
    }
  }
)

test.each([
  {rate: 2_000_000_000, expectedTotal: '12'},
  {rate: 3_000_000_000, expectedTotal: '33'},
])(
  'opens an uncached live quote and keeps BTC when the first rate is $rate',
  async ({rate, expectedTotal}) => {
    const store = createStore()
    mockFetchRate.mockResolvedValue(rate)
    const pending = store.set(syncDataWithChatStateActionAtom, {
      btcAmount: 0.00000001,
      fiatAmount: 11,
      feeAmount: 10,
      btcPrice: 2_000_000_000,
      currency: 'EUR',
      tradePriceType: 'live',
    })
    expect(store.get(calculatorStateAtom).fiatInput).toBe('12')
    await pending
    expect(store.get(calculatorStateAtom)).toMatchObject({
      btcInput: '0.00000001',
      fiatInput: expectedTotal,
    })
  }
)

test('coalesces a shared currency refresh and fills only the current missing fixed rate from current inputs', async () => {
  const store = cachedStore()
  const release = holdRate('GBP')
  const quote: AmountData = {
    tradePriceType: 'frozen',
    btcAmount: 0.01,
    currency: 'GBP',
  }
  const a = store.set(syncDataWithChatStateActionAtom, quote)
  store.set(parentChatAtomAtom, atom(dummyChatWithMessages))
  const b = store.set(syncDataWithChatStateActionAtom, {...quote, feeAmount: 5})
  store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0.02')
  release()
  await Promise.all([a, b])
  expect(
    mockFetchRate.mock.calls.filter(([currency]) => currency === 'GBP')
  ).toHaveLength(1)
  expect(store.get(calculatorStateAtom)).toMatchObject({
    btcInput: '0.02',
    feeAmount: 5,
    fixedBtcPrice: 150000,
    fiatInput: '3150',
  })
})

test('an outstanding frozen price or currency change cannot modify a new marketplace session', async () => {
  const release = holdRate('GBP')
  const store = cachedStore()
  await store.set(syncDataWithChatStateActionAtom, {
    btcAmount: 0.01,
    currency: 'EUR',
  })
  const changed = store.set(updateFiatCurrencyActionAtom, 'GBP')
  const frozen = store.set(setFormDataBasedOnBtcPriceTypeActionAtom, 'frozen')
  await store.set(resetTradeCalculatorStateActionAtom, undefined)
  store.set(calculateBtcValueOnFiatAmountChangeActionAtom, '75')
  const edited = store.get(calculatorStateAtom)
  release()
  await Promise.all([changed, frozen])
  expect(store.get(calculatorStateAtom)).toBe(edited)
  expect(edited).toMatchObject({
    priceSource: 'live',
    fiatCurrency: 'CZK',
    fiatInput: '75',
  })
})

test('marketplace currency changes convert the custom price and preserve the BTC amount', async () => {
  const store = cachedStore()
  await store.set(resetTradeCalculatorStateActionAtom, {
    currency: 'EUR',
    offerType: 'SELL',
    feeAmount: 0,
  })
  store.set(ownPriceAtom, '0')
  expect(store.get(ownPriceSaveButtonDisabledAtom)).toBe(true)
  store.set(saveYourPriceActionAtom)
  expect(store.get(calculatorStateAtom).priceSource).toBe('live')
  store.set(ownPriceAtom, '85000')
  store.set(saveYourPriceActionAtom)
  store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0.01')
  await store.set(updateFiatCurrencyActionAtom, 'CZK')
  expect(store.get(calculatorStateAtom)).toMatchObject({
    priceSource: 'your',
    fixedBtcPrice: 2_125_000,
    btcInput: '0.01',
    fiatInput: '21250',
  })
  await store.set(setFormDataBasedOnBtcPriceTypeActionAtom, 'frozen')
  await store.set(updateFiatCurrencyActionAtom, 'USD')
  expect(store.get(calculatorStateAtom)).toMatchObject({
    priceSource: 'frozen',
    fixedBtcPrice: 200000,
    fiatInput: '2000',
  })
})

test('cannot queue empty, zero-sat or over-limit amounts', async () => {
  const store = cachedStore()
  await store.set(syncDataWithChatStateActionAtom, undefined)
  const save = async (): Promise<boolean> =>
    await store.set(
      saveLocalCalculatedAmountDataStateToMainStateActionAtom,
      store.get(activeCalculatorSessionAtom)
    )()
  expect(await save()).toBe(false)
  store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0')
  expect(store.get(saveButtonDisabledAtom)).toBe(true)
  expect(await save()).toBe(false)
  store.set(calculateBtcValueOnFiatAmountChangeActionAtom, '10001')
  expect(await save()).toBe(false)
  expect(store.get(updatesToBeSentAtom)).toEqual({})
  store.set(calculateBtcValueOnFiatAmountChangeActionAtom, '10000')
  expect(await save()).toBe(true)
})

test.each(['BTC', 'fiat'])(
  'recalculates the other side after editing %s before the first price arrives',
  async (side) => {
    const store = createStore()
    mockFetchRate.mockResolvedValue(100_000)
    const pending = store.set(syncDataWithChatStateActionAtom, {
      btcAmount: 0.001,
      fiatAmount: 100,
      feeAmount: 0,
      btcPrice: 100_000,
      currency: 'EUR',
    })
    if (side === 'BTC')
      store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0.002')
    else store.set(calculateBtcValueOnFiatAmountChangeActionAtom, '200')
    await pending
    expect(store.get(calculatorStateAtom)).toMatchObject({
      btcInput: '0.002',
      fiatInput: '200',
    })
  }
)

test('uses the cached rate on entry and fetches a fresh rate when the user requests one', async () => {
  const store = createStore()
  const quote: AmountData = {btcAmount: 0.012, currency: 'EUR'}
  await store.set(syncDataWithChatStateActionAtom, quote)
  expect(store.get(calculatorStateAtom).fiatInput).toBe('1200')
  mockFetchRate.mockResolvedValue(150_000)
  await store.set(syncDataWithChatStateActionAtom, quote)
  expect(mockFetchRate).toHaveBeenCalledTimes(1)
  await store.set(refreshCurrentBtcPriceActionAtom, 'manual')()
  expect(mockFetchRate).toHaveBeenCalledTimes(2)
  expect(store.get(calculatorStateAtom)).toMatchObject({
    btcInput: '0.012',
    fiatInput: '1800',
  })
})

test('uses the currency and EUR market rates for the checklist limit and retries after a failed fetch', async () => {
  const store = createStore()
  mockFetchRate.mockRejectedValue(new Error('offline'))
  await store.set(syncDataWithChatStateActionAtom, {
    tradePriceType: 'your',
    btcPrice: 200000,
    btcAmount: 0.075,
    fiatAmount: 15000,
    currency: 'USD',
  })
  const save = async (): Promise<boolean> =>
    await store.set(
      saveLocalCalculatedAmountDataStateToMainStateActionAtom,
      store.get(activeCalculatorSessionAtom)
    )()
  expect(await save()).toBe(false)
  expect(mockShowDialog).toHaveBeenLastCalledWith(
    expect.objectContaining({title: 'offerForm.exchangeRateUnavailable'})
  )
  expect(store.get(updatesToBeSentAtom)).toEqual({})
  mockFetchRate.mockImplementation(async (code) =>
    code === 'EUR' ? 100000 : 200000
  )
  expect(await save()).toBe(true)
  expect(store.get(updatesToBeSentAtom).amount?.fiatAmount).toBe(15000)
  store.set(calculateBtcValueOnFiatAmountChangeActionAtom, '20001')
  expect(await save()).toBe(false)
  expect(mockShowDialog).toHaveBeenLastCalledWith(
    expect.objectContaining({
      title: 'tradeChecklist.calculateAmount.exceededTransactionLimit',
    })
  )
})

test.each<NonNullable<AmountData['tradePriceType']>>(['your', 'frozen'])(
  'retries the missing rates from Save after an outage for a %s CHF quote',
  async (tradePriceType) => {
    const store = createStore()
    mockFetchRate.mockRejectedValue(new Error('offline'))
    await store.set(syncDataWithChatStateActionAtom, {
      tradePriceType,
      btcPrice: 100_000,
      btcAmount: 0.015,
      fiatAmount: 1500,
      currency: 'CHF',
    })
    store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0.014')
    const save = async (): Promise<boolean> =>
      await store.set(
        saveLocalCalculatedAmountDataStateToMainStateActionAtom,
        store.get(activeCalculatorSessionAtom)
      )()
    expect(await save()).toBe(false)
    expect(mockShowDialog).toHaveBeenLastCalledWith(
      expect.objectContaining({title: 'offerForm.exchangeRateUnavailable'})
    )
    mockFetchRate.mockImplementation(async (code) =>
      code === 'EUR' ? 100_000 : 40_000
    )
    expect(await save()).toBe(true)
    expect(store.get(updatesToBeSentAtom).amount).toMatchObject({
      btcAmount: 0.014,
      btcPrice: 100_000,
      fiatAmount: 1400,
      currency: 'CHF',
    })
  }
)

test.each<NonNullable<AmountData['tradePriceType']>>([
  'frozen',
  'your',
  'custom',
])(
  'keeps BTC when changing currency or rate after reopening a %s quote',
  async (tradePriceType) => {
    const store = cachedStore()
    await store.set(syncDataWithChatStateActionAtom, {
      tradePriceType,
      currency: 'EUR',
      btcAmount: 0.00000001,
      fiatAmount: 11,
      btcPrice: 2000000000,
      feeAmount: 10,
    })
    expect(store.get(calculatorStateAtom)).toMatchObject({
      btcInput: '0.00000001',
      fiatInput: '12',
    })
    await store.set(updateFiatCurrencyActionAtom, 'USD')
    expect(store.get(calculatorStateAtom)).toMatchObject({
      btcInput: '0.00000001',
      fiatInput: '24',
      fixedBtcPrice: 4_000_000_000,
    })
    store.set(ownPriceAtom, '3000000000')
    store.set(saveYourPriceActionAtom)
    expect(store.get(calculatorStateAtom)).toMatchObject({
      btcInput: '0.00000001',
      fiatInput: '33',
    })
  }
)

test('converts an entered live fiat amount and serializes the same trade in CZK', async () => {
  const store = cachedStore()
  await store.set(syncDataWithChatStateActionAtom, {
    currency: 'EUR',
    feeAmount: 0,
  })
  store.set(calculateBtcValueOnFiatAmountChangeActionAtom, '1200')
  await store.set(updateFiatCurrencyActionAtom, 'CZK')
  expect(store.get(calculatorStateAtom)).toMatchObject({
    fiatCurrency: 'CZK',
    fiatInput: '30000',
    btcInput: '0.012',
    priceSource: 'live',
  })
  expect(
    await store.set(
      saveLocalCalculatedAmountDataStateToMainStateActionAtom,
      store.get(activeCalculatorSessionAtom)
    )()
  ).toBe(true)
  expect(store.get(updatesToBeSentAtom).amount).toMatchObject({
    fiatAmount: 30000,
    btcPrice: 2500000,
    btcAmount: 0.012,
    currency: 'CZK',
    feeAmount: 0,
  })
})

test('keeps the negotiated frozen rate relative to market and preserves the fiat total for a one-sat quote', async () => {
  const store = cachedStore()
  await store.set(syncDataWithChatStateActionAtom, {
    tradePriceType: 'frozen',
    btcPrice: 2_000_000_000,
    feeAmount: 10,
    currency: 'EUR',
    fiatAmount: 11,
    btcAmount: 0.00000001,
  })
  await store.set(updateFiatCurrencyActionAtom, 'CZK')
  const converted = store.get(calculatorStateAtom)
  expect(converted).toMatchObject({
    fiatInput: '300',
    fixedBtcPrice: 50_000_000_000,
    btcInput: '0.00000001',
    feeAmount: 10,
  })
  expect(calculateCalculatorBreakdown(converted, rates.CZK).amounts).toEqual({
    marketValue: 500,
    feeValue: 50,
    total: 300,
  })
  await store.set(updateFiatCurrencyActionAtom, 'EUR')
  expect(store.get(calculatorStateAtom)).toMatchObject({
    fiatInput: '12',
    fixedBtcPrice: 2_000_000_000,
  })
  await store.set(setFormDataBasedOnBtcPriceTypeActionAtom, 'live')
  expect(store.get(calculatorStateAtom)).toMatchObject({
    priceSource: 'live',
    fixedBtcPrice: undefined,
    btcInput: '0.00000001',
    fiatInput: '0',
  })
})

test('converting through a lower denomination and back preserves the entered precision', async () => {
  const store = cachedStore()
  await store.set(syncDataWithChatStateActionAtom, {
    currency: 'CZK',
    feeAmount: 0,
  })
  store.set(calculateBtcValueOnFiatAmountChangeActionAtom, '1200.12')
  const original = store.get(calculatorStateAtom)
  await store.set(updateFiatCurrencyActionAtom, 'EUR')
  expect(store.get(calculatorStateAtom)).toMatchObject({
    fiatInput: '48',
    btcInput: original.btcInput,
  })
  await store.set(updateFiatCurrencyActionAtom, 'USD')
  expect(store.get(calculatorStateAtom).fiatInput).toBe('96')
  store.set(switchBtcOrSatValueActionAtom)
  store.set(amountInputsSwappedAtom, true)
  await store.set(updateFiatCurrencyActionAtom, 'CZK')
  expect(store.get(calculatorStateAtom)).toMatchObject({
    fiatInput: original.fiatInput,
    btcUnit: 'SAT',
    btcInput: '48005',
    inputsSwapped: true,
  })
})

test.each(['EUR', 'CZK'])(
  'keeps the original quote when %s is unavailable and allows retry',
  async (missing) => {
    const store = createStore()
    mockFetchRate.mockImplementation(async (code) => {
      if (code === missing) throw new Error('offline')
      return code === 'EUR' ? rates.EUR : rates.CZK
    })
    await store.set(syncDataWithChatStateActionAtom, {
      tradePriceType: 'your',
      currency: 'EUR',
      btcPrice: 85_000,
      feeAmount: 0,
      fiatAmount: 1020,
      btcAmount: 0.012,
    })
    const original = store.get(calculatorStateAtom)
    expect(await store.set(updateFiatCurrencyActionAtom, 'CZK')).toBe(
      'unavailable'
    )
    expect(store.get(calculatorStateAtom)).toBe(original)
    mockFetchRate.mockImplementation(async (code) =>
      code === 'EUR' ? rates.EUR : rates.CZK
    )
    await store.set(updateFiatCurrencyActionAtom, 'CZK')
    expect(store.get(calculatorStateAtom)).toMatchObject({
      fiatCurrency: 'CZK',
      fiatInput: '25500',
      fixedBtcPrice: 2_125_000,
    })
  }
)

test.each(['EUR', 'USD'] satisfies CurrencyCode[])(
  'a later choice of %s supersedes an outstanding conversion',
  async (currency) => {
    const store = cachedStore()
    await store.set(syncDataWithChatStateActionAtom, {
      currency: 'EUR',
      btcAmount: 0.012,
      feeAmount: 0,
    })
    const release = holdRate('GBP')
    const pending = store.set(updateFiatCurrencyActionAtom, 'GBP')
    expect(store.get(saveButtonDisabledAtom)).toBe(true)
    expect(
      await store.set(
        saveLocalCalculatedAmountDataStateToMainStateActionAtom,
        store.get(activeCalculatorSessionAtom)
      )()
    ).toBe(false)
    store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0.02')
    await store.set(updateFiatCurrencyActionAtom, currency)
    const latest = store.get(calculatorStateAtom)
    release()
    await pending
    expect(store.get(calculatorStateAtom)).toBe(latest)
    expect(latest).toMatchObject({btcInput: '0.02', fiatCurrency: currency})
    expect(store.get(saveButtonDisabledAtom)).toBe(false)
  }
)

test.each([0, -1, Infinity, NaN, Number.MAX_VALUE])(
  'rejects unusable destination rate %s without losing the quote',
  async (invalid) => {
    const store = cachedStore()
    await store.set(syncDataWithChatStateActionAtom, {
      btcAmount: 1,
      currency: 'EUR',
    })
    const original = store.get(calculatorStateAtom)
    mockFetchRate.mockResolvedValue(invalid)
    expect(await store.set(updateFiatCurrencyActionAtom, 'CZK')).toBe(
      'unavailable'
    )
    expect(store.get(calculatorStateAtom)).toEqual(original)
    if (invalid !== Number.MAX_VALUE) {
      mockFetchRate.mockResolvedValue(2_500_000)
      await store.set(updateFiatCurrencyActionAtom, 'CZK')
      expect(store.get(calculatorStateAtom)).toMatchObject({
        fiatCurrency: 'CZK',
        fiatInput: '2500000',
      })
    }
  }
)

test('applies a delayed conversion to the latest BTC edit', async () => {
  const store = cachedStore()
  await store.set(syncDataWithChatStateActionAtom, {
    currency: 'EUR',
    btcAmount: 0.012,
    feeAmount: 0,
  })
  const release = holdRate('GBP')
  const pending = store.set(updateFiatCurrencyActionAtom, 'GBP')
  store.set(calculateFiatValueOnBtcAmountChangeActionAtom, '0.02')
  release()
  await pending
  expect(store.get(calculatorStateAtom)).toMatchObject({
    fiatCurrency: 'GBP',
    btcInput: '0.02',
    fiatInput: '3000',
  })
})

test('a currency pick preserves BTC even when the displayed live source rate has expired', async () => {
  const store = cachedStore()
  await store.set(syncDataWithChatStateActionAtom, {
    currency: 'EUR',
    feeAmount: 0,
  })
  store.set(calculateBtcValueOnFiatAmountChangeActionAtom, '1200')
  store.set(btcPriceDataAtom, (cached) => ({
    ...cached,
    EUR: {state: 'loading', btcPrice: cached.EUR?.btcPrice},
  }))
  mockFetchRate
    .mockClear()
    .mockImplementation(async (code) => (code === 'EUR' ? 120_000 : 3_000_000))
  await store.set(updateFiatCurrencyActionAtom, 'CZK')
  expect(mockFetchRate.mock.calls).toEqual([['CZK']])
  expect(store.get(calculatorStateAtom)).toMatchObject({
    fiatCurrency: 'CZK',
    fiatInput: '36000',
    btcInput: '0.012',
  })
})
