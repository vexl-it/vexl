import {
  type AmountChatMessage,
  type AmountData,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {applyFee} from '../../../components/TradeCalculator/helpers'
import {DECIMALS_FOR_BTC_VALUE} from '../../../utils/bitcoinAmounts'
import calculatePercentageDifference from '../../../utils/calculatePercentageDifference'
import {
  formatDecimal,
  type FormattingLocale,
} from '../../../utils/localization/formatting'
import {type TradeChecklistInState} from '../domain'

type AmountInState = TradeChecklistInState['amount']

interface AmountDataToDisplay {
  by: 'me' | 'them'
  amountData: AmountChatMessage
  status: 'accepted' | 'pending'
}

function normalizePriceSource(
  priceSource: AmountData['tradePriceType']
): NonNullable<AmountData['tradePriceType']> {
  return priceSource === 'custom' ? 'your' : (priceSource ?? 'live')
}

export function equalAmountQuotes(a: AmountData, b: AmountData): boolean {
  return (
    normalizePriceSource(a.tradePriceType) ===
      normalizePriceSource(b.tradePriceType) &&
    a.btcPrice === b.btcPrice &&
    a.btcAmount === b.btcAmount &&
    a.fiatAmount === b.fiatAmount &&
    (a.feeAmount ?? 0) === (b.feeAmount ?? 0) &&
    a.currency === b.currency
  )
}

export function getLatestAmountDataMessage({
  sent,
  received,
}: AmountInState): AmountDataToDisplay | undefined {
  const status = amountSettled({sent, received}) ? 'accepted' : 'pending'

  // Keep the received proposal actionable when two conflicting quotes tie.
  if (
    received &&
    (!sent ||
      received.timestamp > sent.timestamp ||
      (received.timestamp === sent.timestamp && status === 'pending'))
  ) {
    return {
      by: 'them',
      amountData: {
        ...received,
        tradePriceType:
          received.tradePriceType === 'your'
            ? 'custom'
            : received.tradePriceType,
      },
      status,
    }
  }

  return sent ? {by: 'me', amountData: sent, status} : undefined
}

export function getAmountMessageStatus(
  latest: AmountDataToDisplay,
  message: AmountChatMessage,
  direction: 'sent' | 'received'
): AmountDataToDisplay['status'] | 'outdated' {
  const by = direction === 'sent' ? 'me' : 'them'
  return latest.amountData.timestamp === message.timestamp &&
    equalAmountQuotes(latest.amountData, message) &&
    (latest.status === 'accepted' || latest.by === by)
    ? latest.status
    : 'outdated'
}

export function calculateBtcPricePercentageDifference(
  amountDataToDisplay: AmountDataToDisplay | undefined,
  currentBtcPrice: number | undefined
): number | undefined {
  if (
    amountDataToDisplay?.by === 'them' &&
    amountDataToDisplay.amountData.btcPrice &&
    (amountDataToDisplay.amountData.tradePriceType === 'custom' ||
      amountDataToDisplay.amountData.tradePriceType === 'frozen')
  ) {
    return calculatePercentageDifference(
      amountDataToDisplay.amountData.btcPrice,
      currentBtcPrice
    )
  }

  return undefined
}

export function amountSettled({sent, received}: AmountInState): boolean {
  return !!sent && !!received && equalAmountQuotes(sent, received)
}

export function getQuoteTotalFiat(amount: AmountData | undefined): number {
  return Math.round(applyFee(amount?.fiatAmount ?? 0, amount?.feeAmount ?? 0))
}

export function formatQuoteBtc(
  btcAmount: number,
  locale: FormattingLocale
): string {
  return formatDecimal(btcAmount, locale, {
    maximumFractionDigits: DECIMALS_FOR_BTC_VALUE,
  })
}
