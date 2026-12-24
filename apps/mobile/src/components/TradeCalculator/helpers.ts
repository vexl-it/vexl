import {type CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {
  type BtcOrSat,
  type TradePriceType,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {Array, BigDecimal, pipe} from 'effect'
import {
  amountInputToSats,
  amountToSats,
  decimalBtcFromSats,
  fiatToAmountInput,
  formatSats,
  normalizeBtcInput,
  normalizeInputString,
  parseNormalizedInput,
} from '../../utils/bitcoinAmounts'
import {type TFunction} from '../../utils/localization/I18nProvider'
import {
  formatDecimal,
  type FormattingLocale,
} from '../../utils/localization/formatting'

export {
  amountInputToBtc,
  btcToAmountInput,
  btcToSat,
  normalizeBtcInput,
  normalizeInputString,
  parseNormalizedInput,
} from '../../utils/bitcoinAmounts'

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

export function applyFee(amount: number, feeAmount: number): number {
  return amount + amount * (feeAmount / 100)
}

export function isValidPrice(price: number | undefined): price is number {
  return price !== undefined && Number.isFinite(price) && price > 0
}

function offeredBtcPrice(
  btcPrice: number,
  feeAmount: number
): number | undefined {
  const price = applyFee(btcPrice, feeAmount)
  return isValidPrice(price) ? price : undefined
}

function roundedFiatValue(
  btcAmount: BigDecimal.BigDecimal,
  price: number
): number {
  return BigDecimal.unsafeToNumber(
    BigDecimal.round(
      BigDecimal.multiply(btcAmount, BigDecimal.unsafeFromNumber(price))
    )
  )
}

interface BreakdownPrices {
  readonly btcPrice: number | undefined
  readonly feeAmount: number
  readonly enteredFiatAmount?: number
}

function calculateSatsBreakdown(
  {btcPrice, feeAmount, enteredFiatAmount}: BreakdownPrices,
  sats: number | undefined
): {
  readonly pricePerBtc: number | undefined
  readonly amounts?: {
    readonly marketValue: number
    readonly feeValue: number
    readonly total: number
  }
} {
  if (!isValidPrice(btcPrice)) return {pricePerBtc: undefined}

  const pricePerBtc = offeredBtcPrice(btcPrice, feeAmount)
  if (pricePerBtc === undefined || sats === undefined) return {pricePerBtc}

  const wholeSatAmount = decimalBtcFromSats(sats)
  const marketValue = roundedFiatValue(wholeSatAmount, btcPrice)
  const offeredValue = roundedFiatValue(wholeSatAmount, pricePerBtc)
  const total =
    enteredFiatAmount === undefined
      ? offeredValue
      : Math.round(enteredFiatAmount)

  if (
    !Number.isSafeInteger(marketValue) ||
    !Number.isSafeInteger(offeredValue) ||
    !Number.isSafeInteger(total) ||
    (enteredFiatAmount !== undefined && enteredFiatAmount < 0)
  )
    return {pricePerBtc}

  return {
    pricePerBtc,
    amounts: {
      marketValue,
      feeValue: offeredValue - marketValue,
      total,
    },
  }
}

export function calculatePriceBreakdown({
  btcAmount,
  ...prices
}: BreakdownPrices & {
  readonly btcAmount?: number
}): ReturnType<typeof calculateSatsBreakdown> {
  return calculateSatsBreakdown(
    prices,
    btcAmount === undefined ? undefined : amountToSats(btcAmount, 'BTC')
  )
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
  if (!Number.isFinite(feeAmount) || feeAmount <= -100) return []

  return pipe(
    [amountBottomLimit, amountTopLimit],
    Array.filter((total) => Number.isFinite(total) && total > 0),
    Array.dedupe,
    Array.map((total) => ({
      total,
      feeValue: total - Math.round(cancelFee(total, feeAmount)),
    })),
    Array.filter(({feeValue}) => Number.isFinite(feeValue))
  )
}

export function resolveEffectiveBtcPrice(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): EffectiveBtcPrice {
  const price =
    state.priceSource === 'live' ? liveBtcPrice : state.fixedBtcPrice
  return {
    price: isValidPrice(price) ? price : undefined,
    source: state.priceSource,
  }
}

export function calculateCalculatorBreakdown(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): ReturnType<typeof calculatePriceBreakdown> {
  return calculateSatsBreakdown(
    {
      btcPrice: resolveEffectiveBtcPrice(state, liveBtcPrice).price,
      feeAmount: state.feeAmount,
      enteredFiatAmount: state.fiatInput
        ? parseNormalizedInput(state.fiatInput)
        : undefined,
    },
    amountInputToSats(state.btcInput, state.btcUnit)
  )
}

export function calculateFiatFromBtc(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): string {
  if (!state.btcInput) return ''
  const effectivePrice = resolveEffectiveBtcPrice(state, liveBtcPrice).price
  return String(
    calculateSatsBreakdown(
      {btcPrice: effectivePrice, feeAmount: state.feeAmount},
      amountInputToSats(state.btcInput, state.btcUnit)
    ).amounts?.total ?? ''
  )
}

export function calculateBtcFromFiat(
  state: CalculatorState,
  liveBtcPrice: number | undefined
): string {
  const effectivePrice = resolveEffectiveBtcPrice(state, liveBtcPrice).price
  if (!state.fiatInput || effectivePrice === undefined) return ''

  const pricePerBtc = offeredBtcPrice(effectivePrice, state.feeAmount)
  if (pricePerBtc === undefined) return ''

  return fiatToAmountInput(
    parseNormalizedInput(state.fiatInput),
    pricePerBtc,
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

// A currency change translates the existing deal, including any difference
// between the entered total and the value of the nearest whole sat.
export function convertCalculatorCurrency(
  state: CalculatorState,
  currency: CurrencyCode,
  fromMarket: number | undefined,
  toMarket: number
): CalculatorState | undefined {
  if (!isValidPrice(toMarket)) return undefined
  if (state.fiatCurrency === currency && fromMarket === toMarket) return state

  const hasFiatTotal =
    !!state.fiatInput &&
    (state.lastEditedSide === 'fiat' ||
      state.fiatInput !== calculateFiatFromBtc(state, fromMarket))
  if (
    (hasFiatTotal || state.fixedBtcPrice !== undefined) &&
    !isValidPrice(fromMarket)
  )
    return undefined

  const convert = (value: number): BigDecimal.BigDecimal =>
    BigDecimal.unsafeDivide(
      BigDecimal.multiply(
        BigDecimal.unsafeFromNumber(value),
        BigDecimal.unsafeFromNumber(toMarket)
      ),
      BigDecimal.unsafeFromNumber(fromMarket ?? toMarket)
    )

  const fixedBtcPrice =
    state.priceSource === 'live'
      ? undefined
      : state.fixedBtcPrice === undefined
        ? toMarket
        : BigDecimal.unsafeToNumber(convert(state.fixedBtcPrice))
  if (state.priceSource !== 'live' && !isValidPrice(fixedBtcPrice))
    return undefined

  const next = {
    ...state,
    fiatCurrency: currency,
    fixedBtcPrice,
    manualPriceInput: undefined,
  }
  if (!hasFiatTotal) {
    const fiatInput = calculateFiatFromBtc(next, toMarket)
    return state.btcInput && !fiatInput ? undefined : {...next, fiatInput}
  }

  // Calculated totals and the checklist preview both use whole fiat units.
  const fiat = BigDecimal.round(convert(parseNormalizedInput(state.fiatInput)))
  if (!Number.isSafeInteger(BigDecimal.unsafeToNumber(fiat))) return undefined
  const converted = {...next, fiatInput: BigDecimal.format(fiat)}
  return {
    ...converted,
    btcInput: state.btcInput || calculateBtcFromFiat(converted, toMarket),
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
      btcInput: normalizeBtcInput(input, state.btcUnit),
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
  const nextBtcUnit = state.btcUnit === 'BTC' ? 'SAT' : 'BTC'
  const sats = amountInputToSats(state.btcInput, state.btcUnit)
  const nextState: CalculatorState = {
    ...state,
    btcUnit: nextBtcUnit,
    btcInput: formatSats(sats, nextBtcUnit),
  }

  return state.btcInput && state.fiatInput
    ? nextState
    : recalculateOppositeSide(nextState, liveBtcPrice)
}

export function changeFee(
  state: CalculatorState,
  newFee: number,
  liveBtcPrice: number | undefined
): CalculatorState {
  if (!Number.isFinite(newFee) || newFee <= -100 || newFee === state.feeAmount)
    return state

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
  const fiatWithNewFee = Math.round(applyFee(fiatWithoutPreviousFee, newFee))

  return {
    ...state,
    feeAmount: newFee,
    fiatInput:
      Number.isSafeInteger(fiatWithNewFee) && fiatWithNewFee >= 0
        ? String(fiatWithNewFee)
        : '',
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
