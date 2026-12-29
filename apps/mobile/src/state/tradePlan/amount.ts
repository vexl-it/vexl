import {type CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {type AmountData} from '@vexl-next/domain/src/general/tradeChecklist'
import {Array} from 'effect'
import {applyFee, cancelFee} from '../../components/TradeCalculator/helpers'
import {DECIMALS_FOR_BTC_VALUE} from '../currentBtcPriceAtoms'

/** An amount at the live price. Cash includes the premium, as people say it. */
export function amountAtLivePrice({
  btcPrice,
  currency,
  feeAmount,
  value,
}: {
  readonly btcPrice: number
  readonly currency: CurrencyCode
  readonly feeAmount: number
  readonly value: {readonly unit: 'fiat' | 'btc'; readonly value: number}
}): AmountData {
  const btcAmount =
    value.unit === 'btc'
      ? value.value
      : cancelFee(value.value, feeAmount) / btcPrice
  const cash =
    value.unit === 'btc'
      ? applyFee(value.value * btcPrice, feeAmount)
      : value.value
  return {
    btcAmount: Number(btcAmount.toFixed(DECIMALS_FOR_BTC_VALUE)),
    btcPrice,
    currency,
    feeAmount,
    fiatAmount: Math.round(cancelFee(cash, feeAmount)),
    tradePriceType: 'live',
  }
}

/** Round numbers between the limits of the offer, ending with the highest one. */
export function amountsToOffer(
  bottomLimit: number,
  topLimit: number
): readonly number[] {
  const middle = (bottomLimit + topLimit) / 2
  const magnitude = 10 ** Math.max(Math.floor(Math.log10(middle)) - 1, 0)
  const rounded = Math.round(middle / magnitude) * magnitude
  return Array.filter(
    Array.dedupe([bottomLimit, rounded, topLimit]),
    (amount) => amount > 0 && amount <= topLimit
  )
}
