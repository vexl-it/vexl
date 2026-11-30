import {type CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {
  type BtcOrSat,
  type TradePriceType,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {Array, pipe} from 'effect'
import {type TFunction} from '../../utils/localization/I18nProvider'
import {
  formatDecimal,
  type FormattingLocale,
} from '../../utils/localization/formatting'
const DECIMALS_FOR_BTC_VALUE = 8
const SATOSHIS_IN_BTC = 100_000_000

function formatBtcAmount(btcAmount: number): string {
  return btcAmount.toFixed(DECIMALS_FOR_BTC_VALUE).replace(/\.?0+$/, '')
}

export type CalculatorEditedSide = 'btc' | 'fiat'

export interface CalculatorState {
  readonly btcInput: string
  readonly fiatInput: string
  readonly btcUnit: BtcOrSat
  readonly fiatCurrency: CurrencyCode | undefined
  readonly feeAmount: number
  readonly premiumOrDiscountEnabled: boolean
  readonly inputsSwapped: boolean
  readonly priceSource: TradePriceType
  readonly fixedBtcPrice: number | undefined
  readonly manualPriceInput: string | undefined
  readonly lastEditedSide: CalculatorEditedSide
}

export const initialCalculatorState: CalculatorState = {
  btcInput: '',
  fiatInput: '',
  btcUnit: 'BTC',
  fiatCurrency: undefined,
  feeAmount: 0,
  premiumOrDiscountEnabled: false,
  inputsSwapped: false,
  priceSource: 'live',
  fixedBtcPrice: undefined,
  manualPriceInput: undefined,
  lastEditedSide: 'btc',
}

export interface EffectiveBtcPrice {
  readonly price: number | undefined
  readonly source: TradePriceType
}

export function normalizeInputString(input: string): string {
  const normalized = input.replace(/ /g, '').replace(/,/g, '.')

  if (normalized === '') return ''

  if (Number.isNaN(Number(normalized))) return '0'

  if (
    normalized.startsWith('0') &&
    normalized !== '0' &&
    !normalized.includes('.')
  ) {
    return normalized.replace(/^0+/, '')
  }

  return normalized
}

export function parseNormalizedInput(input: string): number {
  const parsed = Number(normalizeInputString(input))
  return Number.isNaN(parsed) ? 0 : parsed
}

export function btcToSat(btcAmount: number): string {
  return `${Math.round(btcAmount * SATOSHIS_IN_BTC)}`
}

export function satToBtc(satAmount: number): string {
  return formatBtcAmount(satAmount / SATOSHIS_IN_BTC)
}

export function formatSavedBtcAmountFromBtcUnit(
  amount: string,
  btcUnit: BtcOrSat
): number {
  const parsedAmount = parseNormalizedInput(amount)
  return btcUnit === 'SAT'
    ? Number(formatBtcAmount(parsedAmount / SATOSHIS_IN_BTC))
    : parsedAmount
}

export function amountInputToBtc(amount: string, btcUnit: BtcOrSat): number {
  const parsedAmount = parseNormalizedInput(amount)
  return btcUnit === 'SAT' ? parsedAmount / SATOSHIS_IN_BTC : parsedAmount
}

export function btcToAmountInput(btcAmount: number, btcUnit: BtcOrSat): string {
  return btcUnit === 'SAT' ? btcToSat(btcAmount) : formatBtcAmount(btcAmount)
}

export function applyFee(amount: number, feeAmount: number): number {
  return amount + amount * (feeAmount / 100)
}

export function calculatePriceBreakdown({
  btcPrice,
  feeAmount,
  btcAmount,
  enteredFiatAmount,
}: {
  readonly btcPrice: number | undefined
  readonly feeAmount: number
  readonly btcAmount?: number
  readonly enteredFiatAmount?: number
}): {
  readonly pricePerBtc: number | undefined
  readonly amounts?: {
    readonly marketValue: number
    readonly feeValue: number
    readonly total: number
  }
} {
  if (!btcPrice) return {pricePerBtc: undefined}

  const pricePerBtc = applyFee(btcPrice, feeAmount)
  if (btcAmount === undefined) return {pricePerBtc}

  const marketValue = Math.round(btcAmount * btcPrice)
  const total = Math.round(enteredFiatAmount ?? btcAmount * pricePerBtc)
  return {
    pricePerBtc,
    amounts: {marketValue, total, feeValue: total - marketValue},
  }
}

export function cancelFee(amount: number, feeAmount: number): number {
  return amount / (1 + feeAmount / 100)
}

export function calculateOfferFeeValues({
  amountBottomLimit,
  amountTopLimit,
  feeAmount,
}: {
  readonly amountBottomLimit: number
  readonly amountTopLimit: number
  readonly feeAmount: number
}): ReadonlyArray<{readonly total: number; readonly feeValue: number}> {
  return pipe(
    [amountBottomLimit, amountTopLimit],
    Array.filter((total) => total > 0),
    Array.dedupe,
    Array.map((total) => ({
      total,
      feeValue: total - Math.round(cancelFee(total, feeAmount)),
    }))
  )
}

export function resolveEffectiveBtcPrice(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): EffectiveBtcPrice {
  if (state.priceSource === 'live') {
    return {
      price: liveBtcPrice,
      source: state.priceSource,
    }
  }

  return {price: state.fixedBtcPrice, source: state.priceSource}
}

export function calculateCalculatorBreakdown(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): ReturnType<typeof calculatePriceBreakdown> {
  return calculatePriceBreakdown({
    btcPrice: resolveEffectiveBtcPrice(state, liveBtcPrice).price,
    feeAmount: state.feeAmount,
    btcAmount: state.btcInput
      ? amountInputToBtc(state.btcInput, state.btcUnit)
      : undefined,
    enteredFiatAmount:
      state.lastEditedSide === 'fiat' && state.fiatInput
        ? parseNormalizedInput(state.fiatInput)
        : undefined,
  })
}

export function calculateFiatFromBtc(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): string {
  const btcAmount = amountInputToBtc(state.btcInput, state.btcUnit)
  const effectivePrice = resolveEffectiveBtcPrice(state, liveBtcPrice).price

  if (!state.btcInput || !effectivePrice) return ''

  return String(
    calculatePriceBreakdown({
      btcPrice: effectivePrice,
      feeAmount: state.feeAmount,
      btcAmount,
    }).amounts?.total ?? ''
  )
}

export function calculateBtcFromFiat(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): string {
  const fiatAmount = parseNormalizedInput(state.fiatInput)
  const effectivePrice = resolveEffectiveBtcPrice(state, liveBtcPrice).price

  if (!state.fiatInput || !effectivePrice) return ''

  return btcToAmountInput(
    cancelFee(fiatAmount, state.feeAmount) / effectivePrice,
    state.btcUnit
  )
}

export function recalculateOppositeSide(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): CalculatorState {
  if (state.lastEditedSide === 'btc') {
    return {
      ...state,
      fiatInput: calculateFiatFromBtc(state, liveBtcPrice),
    }
  }

  return {
    ...state,
    btcInput: calculateBtcFromFiat(state, liveBtcPrice),
  }
}

export function changeBtcInput(
  state: CalculatorState,
  input: string,
  liveBtcPrice: number | undefined
): CalculatorState {
  return recalculateOppositeSide(
    {
      ...state,
      btcInput: normalizeInputString(input),
      lastEditedSide: 'btc',
    },
    liveBtcPrice
  )
}

export function changeFiatInput(
  state: CalculatorState,
  input: string,
  liveBtcPrice: number | undefined
): CalculatorState {
  return recalculateOppositeSide(
    {
      ...state,
      fiatInput: normalizeInputString(input),
      lastEditedSide: 'fiat',
    },
    liveBtcPrice
  )
}

export function changeBtcUnit(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): CalculatorState {
  const btcAmount = amountInputToBtc(state.btcInput, state.btcUnit)
  const nextBtcUnit = state.btcUnit === 'BTC' ? 'SAT' : 'BTC'

  return recalculateOppositeSide(
    {
      ...state,
      btcUnit: nextBtcUnit,
      btcInput: state.btcInput ? btcToAmountInput(btcAmount, nextBtcUnit) : '',
    },
    liveBtcPrice
  )
}

export function changeFee(
  state: CalculatorState,
  newFee: number,
  liveBtcPrice: number | undefined
): CalculatorState {
  if (newFee === state.feeAmount) return state

  if (state.btcInput && resolveEffectiveBtcPrice(state, liveBtcPrice).price) {
    return recalculateOppositeSide(
      {...state, feeAmount: newFee, lastEditedSide: 'btc'},
      liveBtcPrice
    )
  }

  if (!state.fiatInput) {
    return {
      ...state,
      feeAmount: newFee,
    }
  }

  const currentFiatWithFee = parseNormalizedInput(state.fiatInput)
  const fiatWithoutPreviousFee = cancelFee(currentFiatWithFee, state.feeAmount)
  const fiatWithNewFee = applyFee(fiatWithoutPreviousFee, newFee)

  return {
    ...state,
    feeAmount: newFee,
    fiatInput: `${Math.round(fiatWithNewFee)}`,
  }
}

export function disableFee(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): CalculatorState {
  return changeFee(
    {
      ...state,
      premiumOrDiscountEnabled: false,
    },
    0,
    liveBtcPrice
  )
}

export function otherPersonPriceDifferenceText({
  t,
  locale,
  percentageDifference,
}: {
  t: TFunction
  locale: FormattingLocale
  percentageDifference: number
}): string {
  return t(
    percentageDifference < 0
      ? 'tradeChecklist.calculateAmount.otherPersonPriceLowerThanMarket'
      : 'tradeChecklist.calculateAmount.otherPersonPriceHigherThanMarket',
    {percentage: formatDecimal(Math.abs(percentageDifference), locale)}
  )
}
