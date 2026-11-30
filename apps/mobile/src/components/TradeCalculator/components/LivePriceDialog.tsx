import {type BtcPriceDataWithState} from '@vexl-next/domain/src/general/btcPrice'
import {type CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {
  Button,
  Dialog,
  InfoBox,
  PriceBreakdown,
  Typography,
  XStack,
  YStack,
} from '@vexl-next/ui'
import {Array, pipe} from 'effect'
import {useAtomValue} from 'jotai'
import React from 'react'
import {useTranslation} from '../../../utils/localization/I18nProvider'
import {formatFullCurrencyAmount} from '../../../utils/localization/currency'
import {formatInteger} from '../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../utils/localization/formattingLocaleAtom'
import {getOfferFeeLabel} from '../../../utils/offerAmountDetails'
import {AnimatedLiveIndicator} from '../../AnimatedLiveIndicator'
import {calculateOfferFeeValues, calculatePriceBreakdown} from '../helpers'

interface Props {
  readonly visible: boolean
  readonly onClose: () => void
  readonly currency: CurrencyCode
  readonly price: BtcPriceDataWithState | undefined
  readonly feeAmount: number
  readonly offerAmount?: {
    readonly amountBottomLimit: number
    readonly amountTopLimit: number
  }
  readonly description: string
  readonly actionLabel: string
  readonly onAction: () => void
}

export function LivePriceDialog({
  visible,
  onClose,
  currency,
  price,
  feeAmount,
  offerAmount,
  description,
  actionLabel,
  onAction,
}: Props): React.JSX.Element {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const btcPrice = price?.btcPrice?.BTC
  const formatPrice = (value: number | undefined): string =>
    `${value !== undefined ? formatInteger(value, locale) : '-'} ${currency}`
  const oneBtcApprox = t('tradeCalculator.oneBtcApprox')
  const offerFeeValues = offerAmount
    ? calculateOfferFeeValues({...offerAmount, feeAmount})
    : []
  const joinRange = (values: readonly string[]): string =>
    pipe(values, Array.dedupe, Array.join(' – '))
  const offerFeeValueRow = Array.isNonEmptyReadonlyArray(offerFeeValues)
    ? {
        label: t(
          feeAmount > 0
            ? 'tradeCalculator.premiumOnAmount'
            : 'tradeCalculator.discountOnAmount',
          {
            amount: joinRange(
              Array.map(offerFeeValues, ({total}) =>
                formatFullCurrencyAmount(currency, total, locale)
              )
            ),
          }
        ),
        value: `${joinRange(
          Array.map(offerFeeValues, ({feeValue}) =>
            formatInteger(Math.abs(feeValue), locale)
          )
        )} ${currency}`,
      }
    : undefined

  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      footer={
        <>
          <Button flex={1} variant="secondary" onPress={onAction}>
            {actionLabel}
          </Button>
          <Button flex={1} onPress={onClose}>
            {t('common.close')}
          </Button>
        </>
      }
    >
      <XStack ai="center" jc="space-between" gap="$4">
        <XStack
          ai="center"
          gap="$2"
          backgroundColor="$navigationBackgroundHighlight"
          br="$2"
          p="$2"
        >
          <AnimatedLiveIndicator color="$accentYellowPrimary" />
          <Typography variant="micro" color="$accentHighlightPrimary">
            {t('tradeCalculator.liveMarketPrice')}
          </Typography>
        </XStack>
        <Typography variant="micro" color="$foregroundSecondary">
          {t('tradeChecklist.calculateAmount.sourceYadio')}
        </Typography>
      </XStack>
      {feeAmount !== 0 ? (
        <PriceBreakdown
          variant="perBtc"
          marketPriceLabel={t('tradeCalculator.marketPrice')}
          marketPrice={`${oneBtcApprox} ${formatPrice(btcPrice)}`}
          feeLabel={getOfferFeeLabel({feeAmount, locale, t})}
          oneBtcApprox={oneBtcApprox}
          pricePerBtc={formatPrice(
            calculatePriceBreakdown({btcPrice, feeAmount}).pricePerBtc
          )}
          feeValue={offerFeeValueRow}
        />
      ) : (
        <YStack>
          <Typography
            variant="heading2"
            color="$foregroundPrimary"
            fontWeight="700"
          >
            {t('tradeCalculator.oneBtcEquals')}
          </Typography>
          <Typography
            variant="heading2"
            color="$foregroundPrimary"
            fontWeight="700"
          >
            {formatPrice(btcPrice)}
          </Typography>
        </YStack>
      )}
      {price?.state === 'error' && btcPrice !== undefined && (
        <InfoBox variant="yellow">{t('tradeCalculator.stalePrice')}</InfoBox>
      )}
      <Typography variant="paragraphSmall" color="$foregroundSecondary">
        {description}
      </Typography>
    </Dialog>
  )
}
