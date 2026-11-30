import {PriceBreakdown, YStack} from '@vexl-next/ui'
import {useAtomValue} from 'jotai'
import React from 'react'
import {useTranslation} from '../../../utils/localization/I18nProvider'
import {
  formatInteger,
  formatSignedDecimal,
} from '../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../utils/localization/formattingLocaleAtom'
import {getOfferFeeLabel} from '../../../utils/offerAmountDetails'
import {
  btcPriceCurrencyAtom,
  btcPriceForOfferWithStateAtom,
  calculatorStateAtom,
} from '../atoms'
import {calculateCalculatorBreakdown} from '../helpers'

export function CalculatorPriceBreakdown(): React.JSX.Element {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const currency = useAtomValue(btcPriceCurrencyAtom)
  const state = useAtomValue(calculatorStateAtom)
  const livePrice = useAtomValue(btcPriceForOfferWithStateAtom)?.btcPrice?.BTC
  const source = state.priceSource
  const {pricePerBtc, amounts} = calculateCalculatorBreakdown(state, livePrice)
  const formatAmount = (amount: number): string =>
    `${formatInteger(amount, locale)} ${currency}`
  return (
    <YStack
      backgroundColor="$backgroundSecondary"
      px="$5"
      py="$4"
      br="$5"
      borderTopLeftRadius="$2"
      borderTopRightRadius="$2"
    >
      <PriceBreakdown
        variant="money"
        pricePerBtcLabel={t('tradeCalculator.pricePerBtc')}
        pricePerBtc={
          pricePerBtc === undefined
            ? `- ${currency}`
            : `${source === 'live' ? '≈ ' : ''}${formatAmount(pricePerBtc)}`
        }
        amounts={
          amounts
            ? {
                marketValueLabel: t(
                  source === 'custom' || source === 'your'
                    ? 'tradeCalculator.valueAtYourPrice'
                    : 'tradeCalculator.marketValue'
                ),
                marketValue: formatAmount(amounts.marketValue),
                feeLabel: getOfferFeeLabel({
                  feeAmount: state.feeAmount,
                  locale,
                  t,
                }),
                feeValue: `${formatSignedDecimal(amounts.feeValue, locale, 0)} ${currency}`,
                totalLabel: t('tradeCalculator.total'),
                total: formatAmount(amounts.total),
              }
            : undefined
        }
      />
    </YStack>
  )
}
