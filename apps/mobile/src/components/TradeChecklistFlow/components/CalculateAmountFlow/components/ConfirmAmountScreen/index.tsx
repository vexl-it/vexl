import Clipboard from '@react-native-clipboard/clipboard'
import {Button, Copy, Typography, XStack, YStack} from '@vexl-next/ui'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useCallback} from 'react'
import {type TradeChecklistStackScreenProps} from '../../../../../../navigationTypes'
import {tradeOrOriginOfferCurrencyAtom} from '../../../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {
  formatQuoteBtc,
  getQuoteTotalFiat,
} from '../../../../../../state/tradeChecklist/utils/amount'
import {useTranslation} from '../../../../../../utils/localization/I18nProvider'
import {formatInteger} from '../../../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../../../utils/localization/formattingLocaleAtom'
import {getOfferFeeLabel} from '../../../../../../utils/offerAmountDetails'
import {toastNotificationAtom} from '../../../../../ToastNotification/atom'
import {
  btcToAmountInput,
  btcToSat,
} from '../../../../../TradeCalculator/helpers'
import {addAmountActionAtom} from '../../../../atoms/updatesToBeSentAtom'
import {useTradeChecklistExitNavigation} from '../../../../useTradeChecklistExitNavigation'
import {TradeChecklistItemPageLayout} from '../../../TradeChecklistItemPageLayout'

type Props = TradeChecklistStackScreenProps<'ConfirmAmount'>

function ConfirmAmountScreen({
  navigation,
  route: {
    params: {amountData},
  },
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const currentLocale = useAtomValue(formattingLocaleAtom)
  const tradeOrOriginOfferCurrency = useAtomValue(
    tradeOrOriginOfferCurrencyAtom
  )
  const addAmount = useSetAtom(addAmountActionAtom)
  const tradeChecklistExitNavigation = useTradeChecklistExitNavigation()
  const setToastNotification = useSetAtom(toastNotificationAtom)

  const fiatAmount = getQuoteTotalFiat(amountData)
  const fiatCurrency =
    amountData?.currency ?? tradeOrOriginOfferCurrency ?? 'EUR'
  const btcAmount = amountData?.btcAmount ?? 0
  const btc = `${formatQuoteBtc(btcAmount, currentLocale)} BTC`
  const fee = getOfferFeeLabel({
    feeAmount: amountData?.feeAmount,
    locale: currentLocale,
    t,
  })

  const copyValueToClipboard = useCallback(
    (value: string) => {
      Clipboard.setString(value)
      setToastNotification(t('common.copied'))
    },
    [setToastNotification, t]
  )

  const onAcceptButtonPress = useCallback(() => {
    if (!amountData) return

    addAmount(amountData)
    tradeChecklistExitNavigation()
  }, [addAmount, amountData, tradeChecklistExitNavigation])

  const onSuggestDifferentAmountPress = useCallback(() => {
    navigation.navigate('CalculateAmount', {
      amountData,
    })
  }, [amountData, navigation])

  return (
    <TradeChecklistItemPageLayout
      header={{
        title: t('messages.confirmAmount'),
      }}
      bottomButton={{
        disabled: !amountData,
        onPress: onAcceptButtonPress,
        text: t('common.accept'),
        variant: 'primary',
      }}
      scrollable={false}
    >
      <YStack flex={1} gap="$7" pt="$4">
        <YStack
          alignItems="center"
          backgroundColor="$backgroundSecondary"
          borderRadius="$5"
          gap="$3"
          padding="$5"
        >
          <YStack alignItems="center" gap="$2">
            <Typography
              variant="graphPrice"
              color="$foregroundPrimary"
              textAlign="center"
            >
              {`${formatInteger(fiatAmount, currentLocale)} ${fiatCurrency}`}
            </Typography>
            <Typography
              variant="paragraphSmall"
              color="$foregroundSecondary"
              textAlign="center"
            >
              {fee ? `${btc} · ${fee}` : btc}
            </Typography>
          </YStack>
          <Button
            alignSelf="stretch"
            onPress={onSuggestDifferentAmountPress}
            size="small"
            variant="secondary"
          >
            {t('tradeChecklist.calculateAmount.suggestDifferentAmount')}
          </Button>
        </YStack>
        <XStack flexWrap="wrap" gap="$3">
          {!!btcAmount && (
            <Button
              flex={1}
              icon={Copy}
              minWidth="$13"
              onPress={() => {
                copyValueToClipboard(btcToAmountInput(btcAmount, 'BTC'))
              }}
              size="small"
              variant="secondary"
            >
              BTC
            </Button>
          )}
          {!!btcAmount && (
            <Button
              flex={1}
              icon={Copy}
              minWidth="$13"
              onPress={() => {
                copyValueToClipboard(btcToSat(btcAmount))
              }}
              size="small"
              variant="secondary"
            >
              SAT
            </Button>
          )}
          {!!fiatAmount && (
            <Button
              flex={1}
              icon={Copy}
              minWidth="$13"
              onPress={() => {
                copyValueToClipboard(String(fiatAmount))
              }}
              size="small"
              variant="secondary"
            >
              {fiatCurrency}
            </Button>
          )}
        </XStack>
      </YStack>
    </TradeChecklistItemPageLayout>
  )
}

export default ConfirmAmountScreen
