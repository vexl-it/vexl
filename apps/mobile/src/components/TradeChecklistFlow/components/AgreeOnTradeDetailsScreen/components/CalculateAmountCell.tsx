import {useNavigation, type NavigationProp} from '@react-navigation/native'
import {ChecklistCell, MoneyBankNotes} from '@vexl-next/ui'
import {useAtomValue} from 'jotai'
import React, {useCallback, useMemo} from 'react'
import {type TradeChecklistStackParamsList} from '../../../../../navigationTypes'
import {
  tradeChecklistAmountDataAtom,
  tradeOrOriginOfferCurrencyAtom,
} from '../../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {getLatestAmountDataMessage} from '../../../../../state/tradeChecklist/utils/amount'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {
  formatDecimal,
  formatInteger,
} from '../../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../../utils/localization/formattingLocaleAtom'
import {getOfferFeeLabel} from '../../../../../utils/offerAmountDetails'
import createChecklistItemStatusAtom from '../../../atoms/createChecklistItemStatusAtom'
import {amountUpdateToBeSentAtom} from '../../../atoms/updatesToBeSentAtom'
import mapTradeChecklistItemStatusToUiState from './mapTradeChecklistItemStatusToUiState'

function getFractionDigits(number: number): number {
  return number.toString().split('.')[1]?.length ?? 0
}

function CalculateAmountCell(): React.ReactElement {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const navigation: NavigationProp<TradeChecklistStackParamsList> =
    useNavigation()

  const tradeOrOriginOfferCurrency = useAtomValue(
    tradeOrOriginOfferCurrencyAtom
  )
  const amountUpdateToBeSent = useAtomValue(amountUpdateToBeSentAtom)
  const tradeChecklistAmountData = useAtomValue(tradeChecklistAmountDataAtom)
  const itemStatus = useAtomValue(
    useMemo(() => createChecklistItemStatusAtom('CALCULATE_AMOUNT'), [])
  )

  const subtitle = useMemo(() => {
    if (
      !amountUpdateToBeSent &&
      tradeChecklistAmountData.received &&
      tradeChecklistAmountData.received.timestamp >
        (tradeChecklistAmountData.sent?.timestamp ?? 0) &&
      itemStatus !== 'accepted'
    ) {
      const receivedAmount = tradeChecklistAmountData.received
      const btcAmount = receivedAmount.btcAmount ?? 0
      const fiatAmount = receivedAmount.fiatAmount ?? 0

      return t(
        'tradeChecklist.optionsDetail.CALCULATE_AMOUNT.themAddedAmount',
        {
          them: t('common.otherSide'),
          btcAmount: formatDecimal(btcAmount, locale, {
            minimumFractionDigits: getFractionDigits(btcAmount),
          }),
          fiatAmount: formatInteger(fiatAmount, locale),
          currency: tradeOrOriginOfferCurrency,
        }
      )
    }
    return undefined
  }, [
    amountUpdateToBeSent,
    itemStatus,
    locale,
    tradeOrOriginOfferCurrency,
    t,
    tradeChecklistAmountData.received,
    tradeChecklistAmountData.sent?.timestamp,
  ])

  const sideNote = useMemo(() => {
    if (subtitle) return undefined

    const amount =
      amountUpdateToBeSent ??
      tradeChecklistAmountData.sent ??
      tradeChecklistAmountData.received
    if (amount?.btcAmount === undefined) return undefined

    const btc = `${amount.btcAmount} BTC`
    const fee = getOfferFeeLabel({feeAmount: amount.feeAmount, locale, t})
    return fee ? `${btc} · ${fee}` : btc
  }, [amountUpdateToBeSent, tradeChecklistAmountData, subtitle, locale, t])

  const onPress = useCallback(() => {
    if (amountUpdateToBeSent) {
      navigation.navigate('CalculateAmount', {
        amountData: amountUpdateToBeSent,
      })
      return
    }

    const latestAmountDataMessage = getLatestAmountDataMessage(
      tradeChecklistAmountData
    )

    if (
      latestAmountDataMessage?.by === 'them' &&
      latestAmountDataMessage.status === 'pending'
    ) {
      navigation.navigate('ConfirmAmount', {
        amountData: latestAmountDataMessage.amountData,
      })
      return
    }

    navigation.navigate('CalculateAmount', {
      amountData:
        latestAmountDataMessage?.amountData ?? tradeChecklistAmountData.sent,
    })
  }, [amountUpdateToBeSent, navigation, tradeChecklistAmountData])

  return (
    <ChecklistCell
      icon={MoneyBankNotes}
      state={mapTradeChecklistItemStatusToUiState(itemStatus)}
      pressable
      onPress={onPress}
      subtitle={subtitle ?? sideNote}
      headline={t('tradeChecklist.options.CALCULATE_AMOUNT')}
    />
  )
}

export default CalculateAmountCell
