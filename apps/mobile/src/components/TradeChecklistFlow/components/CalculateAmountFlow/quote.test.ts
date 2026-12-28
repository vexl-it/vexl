import {type AmountData} from '@vexl-next/domain/src/general/tradeChecklist'
import {getQuoteTotalFiat} from '../../../../state/tradeChecklist/utils/amount'
import {
  calculateCalculatorBreakdown,
  changeBtcInput,
  changeBtcUnit,
  changeFiatInput,
  type CalculatorState,
} from '../../../TradeCalculator/helpers'
import {openAmountQuote, quoteFromCalculator} from './quote'

test.each([
  {total: 12, rate: 2_000_000_000, expectedBase: 11},
  {total: 5, rate: 500_000_000, expectedBase: 5 / 1.1},
])(
  'round-trips an entered $total EUR total for one sat at +10%',
  ({total, rate, expectedBase}) => {
    const opened = openAmountQuote(undefined, 'EUR', 10, undefined)
    const edited = changeFiatInput(
      {...opened, priceSource: 'your', fixedBtcPrice: rate},
      String(total),
      undefined
    )
    const saved = quoteFromCalculator(edited, undefined, undefined)
    expect(saved).toEqual({
      btcAmount: 0.00000001,
      btcPrice: rate,
      fiatAmount: expectedBase,
      feeAmount: 10,
      tradePriceType: 'your',
      currency: 'EUR',
    })
    expect(getQuoteTotalFiat(saved)).toBe(total)

    const reopened = openAmountQuote(saved, 'EUR', -5, 85_000)
    const inSats = changeBtcUnit(reopened, 85_000)
    expect(inSats).toMatchObject({
      btcInput: '1',
      fiatInput: String(total),
      fixedBtcPrice: rate,
    })
    expect(quoteFromCalculator(inSats, 85_000, saved)).toEqual(saved)
  }
)

test.each([
  {fiatAmount: 10.7, feeAmount: 10, total: '12'},
  {fiatAmount: 6, feeAmount: -40, total: '4'},
])(
  'preserves the original pre-fee base $fiatAmount for a received fixed quote',
  ({fiatAmount, feeAmount, total}) => {
    const received: AmountData = {
      btcAmount: 0.00000001,
      btcPrice: 500_000_000,
      currency: 'EUR',
      fiatAmount,
      feeAmount,
      tradePriceType: 'custom',
    }
    const opened = openAmountQuote(received, 'EUR', 15, 85_000)
    expect(opened).toMatchObject({btcInput: '0.00000001', fiatInput: total})
    expect(quoteFromCalculator(opened, 85_000, received)).toEqual({
      ...received,
      tradePriceType: 'your',
    })
  }
)

test.each<{
  source: 'live' | 'frozen'
  reopenedTotal: string
  reopenedPrice: number
}>([
  {source: 'live', reopenedTotal: '285', reopenedPrice: 150_000},
  {source: 'frozen', reopenedTotal: '190', reopenedPrice: 100_000},
])(
  'saves a BTC-entered $source quote and reopens it at the applicable rate',
  ({source, reopenedTotal, reopenedPrice}) => {
    const rate = 100_000
    const opened = openAmountQuote(undefined, 'EUR', -5, rate)
    const edited = changeBtcInput(
      {
        ...opened,
        priceSource: source,
        fixedBtcPrice: source === 'frozen' ? rate : undefined,
      },
      '0.002',
      rate
    )

    const saved = quoteFromCalculator(edited, rate, undefined)
    expect(saved).toEqual({
      btcAmount: 0.002,
      btcPrice: rate,
      fiatAmount: 200,
      feeAmount: -5,
      tradePriceType: source,
      currency: 'EUR',
    })
    expect(getQuoteTotalFiat(saved)).toBe(190)

    const reopened = openAmountQuote(saved, 'EUR', undefined, 150_000)
    expect(reopened).toMatchObject({
      btcInput: '0.002',
      fiatInput: reopenedTotal,
    })
    expect(quoteFromCalculator(reopened, 150_000, saved)?.btcPrice).toBe(
      reopenedPrice
    )
  }
)

test('preserves both live amounts at the quoted rate and keeps BTC at a new rate', () => {
  const rate = 2_000_000_000
  const opened = openAmountQuote(undefined, 'EUR', 10, rate)
  const edited = changeFiatInput(opened, '12', rate)
  const saved = quoteFromCalculator(edited, rate, undefined)
  expect(saved?.btcAmount).toBe(0.00000001)

  const beforeRefresh = openAmountQuote(saved, 'EUR', undefined, undefined)
  expect(beforeRefresh).toMatchObject({
    btcInput: '0.00000001',
    fiatInput: '12',
    lastEditedSide: 'btc',
  })

  const unchanged = openAmountQuote(saved, 'EUR', undefined, rate)
  expect(unchanged).toEqual(beforeRefresh)
  expect(calculateCalculatorBreakdown(unchanged, rate).amounts).toEqual({
    marketValue: 20,
    feeValue: 2,
    total: 12,
  })

  const reopened = openAmountQuote(saved, 'EUR', undefined, 500_000_000)
  expect(reopened).toMatchObject({
    btcInput: '0.00000001',
    fiatInput: '6',
    lastEditedSide: 'btc',
  })
})

test.each([
  {amount: {btcAmount: 0.001}, pending: {btcInput: '0.001', fiatInput: ''}},
  {amount: {fiatAmount: 100}, pending: {btcInput: '', fiatInput: '100'}},
])(
  'fills the missing side of $amount only when a rate is available',
  ({amount, pending}) => {
    const opened = openAmountQuote(amount, 'EUR', undefined, undefined)
    expect(opened).toMatchObject(pending)
    expect(quoteFromCalculator(opened, undefined, amount)).toBeUndefined()

    const withRate = openAmountQuote(amount, 'EUR', undefined, 100_000)
    expect(withRate).toMatchObject({btcInput: '0.001', fiatInput: '100'})
  }
)

test.each([-1, Infinity, NaN])(
  'recalculates a persisted invalid fiat amount %s from the available BTC',
  (fiatAmount) => {
    const opened = openAmountQuote(
      {btcAmount: 0.001, btcPrice: 100_000, fiatAmount, tradePriceType: 'your'},
      'EUR',
      undefined,
      undefined
    )
    expect(opened).toMatchObject({btcInput: '0.001', fiatInput: '100'})
  }
)

test.each<Partial<CalculatorState>>([
  {btcInput: ''},
  {btcInput: '-1'},
  {btcInput: 'Infinity'},
  {fiatInput: ''},
  {fiatInput: '0'},
  {fiatInput: '-1'},
  {fiatInput: 'Infinity'},
  {feeAmount: -100},
  {feeAmount: NaN},
  {fixedBtcPrice: 0},
  {fixedBtcPrice: Infinity},
])('does not save a quote with invalid input %j', (invalid) => {
  const opened = openAmountQuote(
    {btcAmount: 0.001, btcPrice: 100_000, tradePriceType: 'your'},
    'EUR',
    undefined,
    undefined
  )
  expect(quoteFromCalculator(opened, undefined, undefined)).toBeDefined()
  expect(
    quoteFromCalculator({...opened, ...invalid}, undefined, undefined)
  ).toBeUndefined()
})
