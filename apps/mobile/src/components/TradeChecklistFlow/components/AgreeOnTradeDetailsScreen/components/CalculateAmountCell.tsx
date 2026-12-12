import {useNavigation, type NavigationProp} from '@react-navigation/native'
import {ChecklistCell, MoneyBankNotes} from '@vexl-next/ui'
import {useAtomValue} from 'jotai'
import React, {useMemo} from 'react'
import {type TradeChecklistStackParamsList} from '../../../../../navigationTypes'
import {
  tradeChecklistAmountDataAtom,
  tradeOrOriginOfferCurrencyAtom,
} from '../../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {
  formatQuoteBtc,
  getLatestAmountDataMessage,
  getQuoteTotalFiat,
} from '../../../../../state/tradeChecklist/utils/amount'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {formatInteger} from '../../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../../utils/localization/formattingLocaleAtom'
import {getOfferFeeLabel} from '../../../../../utils/offerAmountDetails'
import createChecklistItemStatusAtom from '../../../atoms/createChecklistItemStatusAtom'
import {amountUpdateToBeSentAtom} from '../../../atoms/updatesToBeSentAtom'
import mapTradeChecklistItemStatusToUiState from './mapTradeChecklistItemStatusToUiState'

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
  const latest = getLatestAmountDataMessage(tradeChecklistAmountData)
  const amount = amountUpdateToBeSent ?? latest?.amountData
  const pendingReceived = latest?.by === 'them' && latest.status === 'pending'

  let subtitle: string | undefined
  if (amount?.btcAmount !== undefined) {
    const btcAmount = formatQuoteBtc(amount.btcAmount, locale)
    if (!amountUpdateToBeSent && pendingReceived) {
      subtitle = t(
        'tradeChecklist.optionsDetail.CALCULATE_AMOUNT.themAddedAmount',
        {
          them: t('common.otherSide'),
          btcAmount,
          fiatAmount: formatInteger(getQuoteTotalFiat(amount), locale),
          currency: amount.currency ?? tradeOrOriginOfferCurrency,
        }
      )
    } else {
      const btc = `${btcAmount} BTC`
      const fee = getOfferFeeLabel({feeAmount: amount.feeAmount, locale, t})
      subtitle = fee ? `${btc} · ${fee}` : btc
    }
  }

  return (
    <ChecklistCell
      icon={MoneyBankNotes}
      state={mapTradeChecklistItemStatusToUiState(itemStatus)}
      pressable
      onPress={() => {
        if (!amountUpdateToBeSent && pendingReceived) {
          navigation.navigate('ConfirmAmount', {amountData: amount})
        } else {
          navigation.navigate('CalculateAmount', {amountData: amount})
        }
      }}
      subtitle={subtitle}
      headline={t('tradeChecklist.options.CALCULATE_AMOUNT')}
    />
  )
}

export default CalculateAmountCell
