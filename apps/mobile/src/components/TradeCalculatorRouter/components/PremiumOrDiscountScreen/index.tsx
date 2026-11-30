import {type OfferType} from '@vexl-next/domain/src/general/offers'
import {
  Button,
  BuySellRangeSlider,
  NavigationBar,
  Screen,
  ScreenFooterSpacer,
  SegmentedPicker,
  Typography,
} from '@vexl-next/ui'
import {XmarkCancelClose} from '@vexl-next/ui/src/icons'
import {ScrollView, XStack, YStack} from '@vexl-next/ui/src/primitives'
import {useAtom, useAtomValue, useSetAtom} from 'jotai'
import React, {useState} from 'react'
import {useTranslation} from '../../../../utils/localization/I18nProvider'
import {formatInteger} from '../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../utils/localization/formattingLocaleAtom'
import {formatSignedFeePercentage} from '../../../../utils/offerAmountDetails'
import {
  getInfoText,
  SLIDER_THRESHOLD,
} from '../../../../utils/premiumOrDiscount'
import useSafeGoBack from '../../../../utils/useSafeGoBack'
import {
  applyFeeOnFeeChangeActionAtom,
  btcPriceCurrencyAtom,
  btcPriceForOfferWithStateAtom,
  calculatorStateAtom,
} from '../../../TradeCalculator/atoms'
import {changeFee, parseNormalizedInput} from '../../../TradeCalculator/helpers'
import {offerTypeAtom} from '../../atoms'

function useOfferTypeTabs(): ReadonlyArray<{
  readonly label: string
  readonly value: OfferType
}> {
  const {t} = useTranslation()
  return [
    {label: t('offerForm.sellBitcoin'), value: 'SELL'},
    {label: t('offerForm.buyBitcoin'), value: 'BUY'},
  ]
}

function PremiumOrDiscountScreen(): React.ReactElement {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const goBack = useSafeGoBack()

  const [offerType, setOfferType] = useAtom(offerTypeAtom)
  const state = useAtomValue(calculatorStateAtom)
  const liveBtcPrice = useAtomValue(btcPriceForOfferWithStateAtom)?.btcPrice
    ?.BTC
  const fiatCurrency = useAtomValue(btcPriceCurrencyAtom)
  const applyFeeOnFeeChange = useSetAtom(applyFeeOnFeeChangeActionAtom)
  const [draftFee, setDraftFee] = useState(state.feeAmount)
  const [draftOfferType, setDraftOfferType] = useState(offerType)
  const tabs = useOfferTypeTabs()
  const isBuy = draftOfferType === 'BUY'

  const priceTagText =
    draftFee === 0
      ? t('offerForm.premiumOrDiscount.marketPrice')
      : formatSignedFeePercentage(draftFee, locale)
  const infoText = getInfoText(draftFee, isBuy, t)
  const {fiatInput} = changeFee(state, draftFee, liveBtcPrice)
  const amountText = fiatInput
    ? t(
        isBuy
          ? 'offerForm.premiumOrDiscount.youllPayAround'
          : 'offerForm.premiumOrDiscount.youllGetAround',
        {
          amount: `${formatInteger(parseNormalizedInput(fiatInput), locale)} ${fiatCurrency}`,
        }
      )
    : ''

  return (
    <Screen
      navigationBar={
        <NavigationBar
          style="back"
          title={t('tradeChecklist.calculateAmount.premiumOrDiscount')}
          rightActions={[
            {
              icon: XmarkCancelClose,
              onPress: goBack,
              variant: 'normal',
            },
          ]}
        />
      }
      footer={
        <Button
          onPress={() => {
            setOfferType(draftOfferType)
            applyFeeOnFeeChange(draftFee)
            goBack()
          }}
        >
          {t('common.save')}
        </Button>
      }
    >
      <ScrollView f={1} showsVerticalScrollIndicator={false}>
        <YStack gap="$7">
          <SegmentedPicker
            tabs={tabs}
            activeTab={draftOfferType}
            onTabPress={setDraftOfferType}
          />

          <YStack gap="$5">
            <XStack alignItems="center" justifyContent="space-between" gap="$4">
              <Typography
                variant="paragraphDemibold"
                color="$foregroundPrimary"
                flex={1}
              >
                {isBuy
                  ? t('offerForm.premiumOrDiscount.youBuyBtcFor')
                  : t('offerForm.premiumOrDiscount.youSellBtcFor')}
              </Typography>
              <XStack
                backgroundColor="$backgroundSecondary"
                paddingHorizontal="$4"
                paddingVertical="$3"
                borderRadius="$3"
              >
                <Typography variant="paragraphSmall" color="$foregroundPrimary">
                  {priceTagText}
                </Typography>
              </XStack>
            </XStack>

            <BuySellRangeSlider
              leftLabel={
                isBuy
                  ? t('offerForm.premiumOrDiscount.buyCheaply')
                  : t('offerForm.premiumOrDiscount.sellFaster')
              }
              rightLabel={
                isBuy
                  ? t('offerForm.premiumOrDiscount.buyFaster')
                  : t('offerForm.premiumOrDiscount.earnMore')
              }
              minPercentage={-SLIDER_THRESHOLD}
              maxPercentage={SLIDER_THRESHOLD}
              percentage={draftFee}
              onPercentageChange={setDraftFee}
              infoText={infoText}
              amountText={amountText}
            />
          </YStack>
        </YStack>
        <ScreenFooterSpacer />
      </ScrollView>
    </Screen>
  )
}

export default PremiumOrDiscountScreen
