import Clipboard from '@react-native-clipboard/clipboard'
import {useNavigation} from '@react-navigation/native'
import {Button, Copy, tokens, XStack, YStack} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/dist/react'
import {Option} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useCallback} from 'react'
import {type ChatMessageWithState} from '../../../../../state/chat/domain'
import {
  formatQuoteBtc,
  getAmountMessageStatus,
  getLatestAmountDataMessage,
  getQuoteTotalFiat,
} from '../../../../../state/tradeChecklist/utils/amount'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {formatInteger} from '../../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../../utils/localization/formattingLocaleAtom'
import {getOfferFeeLabel} from '../../../../../utils/offerAmountDetails'
import {toastNotificationAtom} from '../../../../ToastNotification/atom'
import {
  btcToAmountInput,
  btcToSat,
  otherPersonPriceDifferenceText,
} from '../../../../TradeCalculator/helpers'
import {chatMolecule} from '../../../atoms'
import VexlbotActionCard from './VexlbotActionCard'
import VexlbotNextActionSuggestion from './VexlbotNextActionSuggestion'

interface Props {
  message: ChatMessageWithState
}

function TradeChecklistAmountView({message}: Props): React.ReactElement | null {
  const {t} = useTranslation()
  const navigation = useNavigation()
  const {
    chatIdAtom,
    publicKeyPemBase64Atom,
    tradeChecklistAmountAtom,
    tradeOrOriginOfferCurrencyAtom,
    btcPricePercentageDifferenceToDisplayInVexlbotMessageAtom,
    lastTradeChecklistMessageAtom,
  } = useMolecule(chatMolecule)
  const tradeOrOriginOfferCurrency = useAtomValue(
    tradeOrOriginOfferCurrencyAtom
  )
  const lastTradeChecklistMessage = useAtomValue(lastTradeChecklistMessageAtom)
  const currentLocale = useAtomValue(formattingLocaleAtom)
  const amountData = useAtomValue(tradeChecklistAmountAtom)
  const latest = getLatestAmountDataMessage(amountData)
  const chatId = useAtomValue(chatIdAtom)
  const inboxKey = useAtomValue(publicKeyPemBase64Atom)
  const setToastNotification = useSetAtom(toastNotificationAtom)
  const btcPricePercentageDifference = useAtomValue(
    btcPricePercentageDifferenceToDisplayInVexlbotMessageAtom
  )
  const toastContent = t('common.copied')
  const copyActionGap = tokens.space[2].val
  const copyActionMinWidth = tokens.size[13].val

  const copyValueToClipboard = useCallback(
    (value: string) => {
      Clipboard.setString(value)
      setToastNotification(toastContent)
    },
    [setToastNotification, toastContent]
  )

  if (
    !latest ||
    message.message.messageType !== 'TRADE_CHECKLIST_UPDATE' ||
    (message.state !== 'sent' && message.state !== 'received')
  )
    return null

  const quote = message.message.tradeChecklistUpdate?.amount
  if (!quote?.btcAmount) return null

  const {btcAmount, btcPrice = 0, feeAmount} = quote
  const fiatAmount = getQuoteTotalFiat(quote)
  const currency = quote.currency ?? tradeOrOriginOfferCurrency
  const status = getAmountMessageStatus(latest, quote, message.state)
  const pendingReceived = status === 'pending' && message.state === 'received'
  const introText =
    pendingReceived && btcPricePercentageDifference !== undefined
      ? otherPersonPriceDifferenceText({
          t,
          locale: currentLocale,
          percentageDifference: btcPricePercentageDifference,
        })
      : undefined
  const amountQuote = `${formatInteger(fiatAmount, currentLocale)} ${currency} = ${formatQuoteBtc(btcAmount, currentLocale)} BTC`
  const feeText = getOfferFeeLabel({feeAmount, locale: currentLocale, t})
  const exchangeRate = `${t('messages.exchangeRate')}${formatInteger(btcPrice, currentLocale)} ${currency}`
  const amountDescription = `${amountQuote}\n${feeText ? `${feeText}\n` : ''}${exchangeRate}`

  const pendingLabel = pendingReceived
    ? t('vexlbot.reactionRequired')
    : t('vexlbot.waitingFor', {username: t('common.otherSide')})
  const statusLabel =
    status === 'outdated'
      ? t('common.outdated')
      : status === 'accepted'
        ? t('common.accepted')
        : pendingLabel
  const statusVariant =
    status === 'outdated'
      ? 'outdated'
      : status === 'accepted'
        ? 'waiting'
        : 'waitingForConfirmation'

  return (
    <>
      <VexlbotActionCard
        mt="$2"
        description={introText ?? amountDescription}
        details={introText ? [amountDescription] : undefined}
        statusLabel={statusLabel}
        statusVariant={statusVariant}
        title={t('messages.confirmAmount')}
      >
        <YStack gap="$3">
          {status === 'accepted' && (
            <XStack flexWrap="wrap" gap={copyActionGap}>
              <Button
                f={1}
                icon={Copy}
                minWidth={copyActionMinWidth}
                onPress={() => {
                  copyValueToClipboard(btcToAmountInput(btcAmount, 'BTC'))
                }}
                size="small"
                variant="secondary"
              >
                BTC
              </Button>
              <Button
                f={1}
                icon={Copy}
                minWidth={copyActionMinWidth}
                onPress={() => {
                  copyValueToClipboard(btcToSat(btcAmount))
                }}
                size="small"
                variant="secondary"
              >
                SAT
              </Button>
              {!!fiatAmount && (
                <Button
                  f={1}
                  icon={Copy}
                  minWidth={copyActionMinWidth}
                  onPress={() => {
                    copyValueToClipboard(String(fiatAmount))
                  }}
                  size="small"
                  variant="secondary"
                >
                  {currency}
                </Button>
              )}
            </XStack>
          )}
          {pendingReceived ? (
            <XStack gap={copyActionGap}>
              <Button
                f={1}
                onPress={() => {
                  navigation.navigate('TradeChecklistFlow', {
                    screen: 'ConfirmAmount',
                    params: {amountData: latest.amountData},
                    chatId,
                    inboxKey,
                  })
                }}
                size="medium"
                variant="primary"
              >
                {t('messages.confirmOrEdit')}
              </Button>
            </XStack>
          ) : null}
        </YStack>
      </VexlbotActionCard>
      {status === 'accepted' &&
        Option.isSome(lastTradeChecklistMessage) &&
        lastTradeChecklistMessage.value.message.uuid ===
          message.message.uuid && <VexlbotNextActionSuggestion />}
    </>
  )
}

export default TradeChecklistAmountView
