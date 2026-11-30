import {CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {type BtcOrSat} from '@vexl-next/domain/src/general/tradeChecklist'
import {
  localizeDecimalInput,
  normalizeLocalizedDecimalInput,
} from '@vexl-next/ui/src/components/normalizeLocalizedDecimalInput'
import {Schema} from 'effect'
import {
  calculateBtcFromFiat,
  calculateCalculatorBreakdown,
  calculateFiatFromBtc,
  calculateOfferFeeValues,
  calculatePriceBreakdown,
  changeBtcInput,
  changeBtcUnit,
  changeFee,
  changeFiatInput,
  formatSavedBtcAmountFromBtcUnit,
  normalizeInputString,
  recalculateOppositeSide,
  type CalculatorState,
} from '../helpers'

const baseState: CalculatorState = {
  btcInput: '',
  fiatInput: '',
  btcUnit: 'BTC',
  fiatCurrency: Schema.decodeSync(CurrencyCode)('USD'),
  feeAmount: 0,
  premiumOrDiscountEnabled: false,
  inputsSwapped: false,
  priceSource: 'live',
  fixedBtcPrice: undefined,
  manualPriceInput: undefined,
  lastEditedSide: 'btc',
}

const liveUsdBtcPrice = 100_000

describe('TradeCalculator domain transitions', () => {
  test('normalizes editable input without storing thousands separators', () => {
    expect(normalizeInputString('100 000')).toBe('100000')
    expect(normalizeInputString('1,25')).toBe('1.25')
  })

  test.each([
    'en-US',
    'ar',
    'bg',
    'cs',
    'de',
    'es',
    'fa',
    'fi',
    'fr',
    'id',
    'it',
    'ja',
    'nl',
    'no',
    'pcm',
    'pl',
    'pt',
    'sk',
    'sv',
    'sw',
    'tr',
    'uk',
    'zh',
  ])('preserves BTC decimals for the %s locale', (locale) => {
    expect(normalizeLocalizedDecimalInput('0.005', locale)).toBe('0.005')
    expect(normalizeLocalizedDecimalInput('0,005', locale)).toBe('0.005')
    expect(
      normalizeLocalizedDecimalInput(
        localizeDecimalInput('0.005', locale),
        locale
      )
    ).toBe('0.005')
  })

  test('normalizes localized digits and unambiguous grouping separators', () => {
    expect(normalizeLocalizedDecimalInput('۰٫۰۰۵', 'fa')).toBe('0.005')
    expect(normalizeLocalizedDecimalInput('1,234,567', 'en-US')).toBe('1234567')
    expect(normalizeLocalizedDecimalInput('1.234.567', 'cs')).toBe('1234567')
    expect(normalizeLocalizedDecimalInput('1.234,56', 'cs')).toBe('1234.56')
  })

  test('does not require Intl.NumberFormat.formatToParts support', () => {
    const formatToPartsSpy = jest
      .spyOn(Intl.NumberFormat.prototype, 'formatToParts')
      .mockImplementation(() => {
        throw new Error('formatToParts is unavailable')
      })

    try {
      expect(normalizeLocalizedDecimalInput('0.005', 'cs')).toBe('0.005')
      expect(formatToPartsSpy).not.toHaveBeenCalled()
    } finally {
      formatToPartsSpy.mockRestore()
    }
  })

  test('BTC input updates fiat and clearing BTC clears fiat', () => {
    const withBtc = changeBtcInput(baseState, '0.5', liveUsdBtcPrice)

    expect(withBtc.btcInput).toBe('0.5')
    expect(withBtc.fiatInput).toBe('50000')

    expect(changeBtcInput(withBtc, '', liveUsdBtcPrice).fiatInput).toBe('')
  })

  test('fiat input updates BTC and clearing fiat clears BTC', () => {
    const withFiat: CalculatorState = {
      ...baseState,
      fiatInput: '25000',
      lastEditedSide: 'fiat',
    }

    expect(calculateBtcFromFiat(withFiat, liveUsdBtcPrice)).toBe('0.25')
    expect(
      calculateBtcFromFiat({...withFiat, fiatInput: ''}, liveUsdBtcPrice)
    ).toBe('')
  })

  test.each([
    {feeAmount: 10, input: '112.5', total: 113, feeValue: 13},
    {feeAmount: -10, input: '88.25', total: 88, feeValue: -12},
  ])(
    'uses the entered fiat total for $input at $feeAmount%',
    ({feeAmount, input, total, feeValue}) => {
      const rate = 2_000_000_000
      const state = changeFiatInput({...baseState, feeAmount}, input, rate)
      expect(state.btcInput).toBe('0.00000005')
      const amounts = {marketValue: 100, total, feeValue}
      expect(calculateCalculatorBreakdown(state, rate).amounts).toEqual(amounts)
      const inSats = changeBtcUnit(state, rate)
      expect(inSats.btcInput).toBe('5')
      expect(inSats.fiatInput).toBe(input)
      expect(calculateCalculatorBreakdown(inSats, rate).amounts).toEqual(
        amounts
      )
      const editedBtc = changeBtcInput(inSats, '5', rate)
      expect(calculateCalculatorBreakdown(editedBtc, rate).amounts?.total).toBe(
        Number(editedBtc.fiatInput)
      )
      expect(editedBtc.fiatInput).not.toBe(String(total))
    }
  )

  test('BTC/SAT toggle preserves economic value', () => {
    const satState = changeBtcUnit(
      {
        ...baseState,
        btcInput: '0.001',
      },
      liveUsdBtcPrice
    )

    expect(satState.btcUnit).toBe('SAT')
    expect(satState.btcInput).toBe('100000')
    expect(satState.fiatInput).toBe('100')

    const btcState = changeBtcUnit(satState, liveUsdBtcPrice)

    expect(btcState.btcUnit).toBe('BTC')
    expect(btcState.btcInput).toBe('0.001')
  })

  test('fee change preserves fee-free fiat amount and reapplies new fee', () => {
    const stateWithTenPercentFee = {
      ...baseState,
      fiatInput: '110',
      feeAmount: 10,
    }

    expect(changeFee(stateWithTenPercentFee, 20, undefined).fiatInput).toBe(
      '120'
    )
  })

  test('live refresh recalculates live source but keeps fixed custom price stable', () => {
    const liveState: CalculatorState = {
      ...baseState,
      btcInput: '1',
      priceSource: 'live',
    }
    const customState: CalculatorState = {
      ...liveState,
      priceSource: 'custom',
      fixedBtcPrice: 90_000,
    }

    expect(recalculateOppositeSide(liveState, 110_000).fiatInput).toBe('110000')
    expect(recalculateOppositeSide(customState, 110_000).fiatInput).toBe(
      '90000'
    )
  })

  test.each([
    {feeAmount: 7, total: 108, feeValue: 7},
    {feeAmount: -3, total: 98, feeValue: -3},
    {feeAmount: 0, total: 101, feeValue: 0},
  ])(
    'breakdown adds up after rounding a $feeAmount% BTC trade',
    ({feeAmount, total, feeValue}) => {
      const rate = 100_550
      const state = changeBtcInput({...baseState, feeAmount}, '0.001', rate)
      const breakdown = calculateCalculatorBreakdown(state, rate)
      expect(breakdown.amounts).toEqual({marketValue: 101, feeValue, total})
      expect(String(total)).toBe(calculateFiatFromBtc(state, rate))
      expect(
        calculateCalculatorBreakdown(changeBtcUnit(state, rate), rate)
      ).toEqual(breakdown)
    }
  )

  test('returns only the unrounded adjusted rate for empty inputs', () => {
    expect(calculatePriceBreakdown({btcPrice: 105, feeAmount: 2.5})).toEqual({
      pricePerBtc: 107.625,
    })
    expect(
      calculatePriceBreakdown({btcPrice: undefined, feeAmount: 7, btcAmount: 1})
    ).toEqual({pricePerBtc: undefined})
  })

  test.each([
    {
      name: 'a premium across a range',
      amountBottomLimit: 200,
      amountTopLimit: 1500,
      feeAmount: 7,
      expected: [
        {total: 200, feeValue: 13},
        {total: 1500, feeValue: 98},
      ],
    },
    {
      name: 'a discount across a range',
      amountBottomLimit: 200,
      amountTopLimit: 1500,
      feeAmount: -5,
      expected: [
        {total: 200, feeValue: -11},
        {total: 1500, feeValue: -79},
      ],
    },
    {
      name: 'a market price offer',
      amountBottomLimit: 200,
      amountTopLimit: 1500,
      feeAmount: 0,
      expected: [
        {total: 200, feeValue: 0},
        {total: 1500, feeValue: 0},
      ],
    },
    {
      name: 'a single amount',
      amountBottomLimit: 500,
      amountTopLimit: 500,
      feeAmount: 7,
      expected: [{total: 500, feeValue: 33}],
    },
    {
      name: 'an up-to range',
      amountBottomLimit: 0,
      amountTopLimit: 1500,
      feeAmount: 7,
      expected: [{total: 1500, feeValue: 98}],
    },
  ])(
    'calculates the offer fee value for $name',
    ({amountBottomLimit, amountTopLimit, feeAmount, expected}) => {
      expect(
        calculateOfferFeeValues({amountBottomLimit, amountTopLimit, feeAmount})
      ).toEqual(expected)
    }
  )

  test.each<{btcUnit: BtcOrSat; feeAmount: number}>([
    {btcUnit: 'BTC', feeAmount: 7},
    {btcUnit: 'SAT', feeAmount: -5},
  ])(
    'offer fee value matches the calculator for a typed total in $btcUnit at $feeAmount%',
    ({btcUnit, feeAmount}) => {
      const rate = 84_250
      const typed = changeFiatInput(
        {...baseState, btcUnit, feeAmount, premiumOrDiscountEnabled: true},
        '1500',
        rate
      )
      expect(calculateCalculatorBreakdown(typed, rate).amounts?.feeValue).toBe(
        calculateOfferFeeValues({
          amountBottomLimit: 1500,
          amountTopLimit: 1500,
          feeAmount,
        })[0]?.feeValue
      )
    }
  )

  test.each([
    {newFee: 10, expected: '111'},
    {newFee: -10, expected: '90'},
    {newFee: 0, expected: '100'},
  ])(
    'reprices BTC at the manual rate for a $newFee% draft',
    ({newFee, expected}) => {
      const state = changeBtcInput(
        {
          ...baseState,
          priceSource: 'your',
          fixedBtcPrice: 100_450,
          feeAmount: 1,
        },
        '0.0010002',
        liveUsdBtcPrice
      )
      const preview = changeFee(state, newFee, liveUsdBtcPrice)
      expect(preview.fiatInput).toBe(expected)
      expect(
        calculateCalculatorBreakdown(preview, liveUsdBtcPrice).amounts?.total
      ).toBe(Number(expected))
      expect(state).toMatchObject({
        btcInput: '0.0010002',
        fiatInput: '101',
        feeAmount: 1,
      })
    }
  )

  test('saving SAT input stores BTC amount numerically', () => {
    expect(formatSavedBtcAmountFromBtcUnit('100 000', 'SAT')).toBe(0.001)
  })

  test('manual price uses fixed price instead of live market price', () => {
    const ownPriceState: CalculatorState = {
      ...baseState,
      btcInput: '1',
      priceSource: 'your',
      fixedBtcPrice: 90_000,
      fiatCurrency: Schema.decodeSync(CurrencyCode)('USD'),
    }

    expect(calculateFiatFromBtc(ownPriceState, 100_000)).toBe('90000')
  })
})
