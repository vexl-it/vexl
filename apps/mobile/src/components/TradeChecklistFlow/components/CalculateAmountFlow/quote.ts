import {type CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {type AmountData} from '@vexl-next/domain/src/general/tradeChecklist'
import {
  amountInputToBtc,
  applyFee,
  btcToAmountInput,
  cancelFee,
  initialCalculatorState,
  parseNormalizedInput,
  recalculateOppositeSide,
  resolveEffectiveBtcPrice,
  type CalculatorState,
} from '../../../TradeCalculator/helpers'

export function openAmountQuote(
  amount: AmountData | undefined,
  currency: CurrencyCode,
  offerFee: number | undefined,
  livePrice: number | undefined
): CalculatorState {
  const feeAmount = (amount ? amount.feeAmount : offerFee) ?? 0
  const priceSource = amount?.tradePriceType ?? 'live'
  const state: CalculatorState = {
    ...initialCalculatorState,
    fiatCurrency: currency,
    feeAmount,
    premiumOrDiscountEnabled: feeAmount !== 0,
    priceSource,
    fixedBtcPrice:
      priceSource === 'live'
        ? undefined
        : amount?.btcPrice &&
            Number.isFinite(amount.btcPrice) &&
            amount.btcPrice > 0
          ? amount.btcPrice
          : livePrice,
    btcInput:
      amount?.btcAmount !== undefined
        ? btcToAmountInput(amount.btcAmount, 'BTC')
        : '',
  }
  if (amount?.fiatAmount !== undefined) {
    const total = Math.round(applyFee(amount.fiatAmount, feeAmount))
    if (Number.isSafeInteger(total) && total >= 0 && amount.fiatAmount >= 0) {
      const quoted = {...state, fiatInput: String(total)}
      if (!state.btcInput) {
        return recalculateOppositeSide(
          {...quoted, lastEditedSide: 'fiat'},
          livePrice
        )
      }
      return priceSource === 'live' &&
        livePrice &&
        livePrice !== amount.btcPrice
        ? recalculateOppositeSide(quoted, livePrice)
        : quoted
    }
  }
  return recalculateOppositeSide(state, livePrice)
}

export function quoteFromCalculator(
  state: CalculatorState,
  livePrice: number | undefined,
  original: AmountData | undefined
): AmountData | undefined {
  const btcPrice = resolveEffectiveBtcPrice(state, livePrice).price
  const btcAmount = amountInputToBtc(state.btcInput, state.btcUnit)
  const total = Math.round(parseNormalizedInput(state.fiatInput))
  if (
    !btcPrice ||
    !Number.isFinite(btcPrice) ||
    btcPrice <= 0 ||
    !Number.isFinite(btcAmount) ||
    btcAmount <= 0 ||
    !Number.isSafeInteger(total) ||
    total <= 0 ||
    !Number.isFinite(state.feeAmount) ||
    state.feeAmount <= -100
  )
    return undefined

  const base = cancelFee(total, state.feeAmount)
  const wholeBase = Math.round(base)
  const existingBase = original?.fiatAmount
  const fiatAmount =
    existingBase !== undefined &&
    Math.round(applyFee(existingBase, state.feeAmount)) === total
      ? existingBase
      : Math.round(applyFee(wholeBase, state.feeAmount)) === total
        ? wholeBase
        : base
  return {
    btcAmount,
    btcPrice,
    fiatAmount,
    feeAmount: state.feeAmount,
    tradePriceType: state.priceSource === 'custom' ? 'your' : state.priceSource,
    currency: state.fiatCurrency ?? 'USD',
  }
}
