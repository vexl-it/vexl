import {InfoBox} from '@vexl-next/ui'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useCallback, useLayoutEffect, useMemo} from 'react'
import {type TradeChecklistStackScreenProps} from '../../../../../../navigationTypes'
import calculatePercentageDifference from '../../../../../../utils/calculatePercentageDifference'
import {dismissKeyboardAndResolveOnLayoutUpdate} from '../../../../../../utils/dismissKeyboardPromise'
import {useTranslation} from '../../../../../../utils/localization/I18nProvider'
import {formattingLocaleAtom} from '../../../../../../utils/localization/formattingLocaleAtom'
import {
  btcPriceForOfferWithStateAtom,
  tradeBtcPriceAtom,
  tradePriceTypeAtom,
} from '../../../../../TradeCalculator/atoms'
import TradeCalculator from '../../../../../TradeCalculator/components/TradeCalculator'
import {otherPersonPriceDifferenceText} from '../../../../../TradeCalculator/helpers'
import {activeCalculatorSessionAtom} from '../../../../../TradeCalculator/prices'
import {useTradeChecklistExitNavigation} from '../../../../useTradeChecklistExitNavigation'
import {TradeChecklistItemPageLayout} from '../../../TradeChecklistItemPageLayout'
import {
  isOtherSideAmountDataNewerThanMineAtom,
  saveButtonDisabledAtom,
  saveLocalCalculatedAmountDataStateToMainStateActionAtom,
  syncDataWithChatStateActionAtom,
} from '../../atoms'

type Props = TradeChecklistStackScreenProps<'CalculateAmount'>

function CalculateAmountScreen({
  navigation,
  route: {
    params: {amountData},
  },
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)

  const isOtherSideAmountDataNewerThanMine = useAtomValue(
    isOtherSideAmountDataNewerThanMineAtom
  )
  const session = useAtomValue(activeCalculatorSessionAtom)
  const saveButtonDisabled = useAtomValue(saveButtonDisabledAtom)
  const tradePriceType = useAtomValue(tradePriceTypeAtom)

  const tradeChecklistExitNavigation = useTradeChecklistExitNavigation()
  const syncDataWithChatState = useSetAtom(syncDataWithChatStateActionAtom)
  const saveLocalCalculatedAmountDataStateToMainState = useSetAtom(
    saveLocalCalculatedAmountDataStateToMainStateActionAtom
  )
  const btcPriceForOfferWithState = useAtomValue(btcPriceForOfferWithStateAtom)

  const tradeBtcPrice = useAtomValue(tradeBtcPriceAtom)
  const btcPricePercentageDifference = useMemo(() => {
    if (tradePriceType === 'custom' && tradeBtcPrice)
      return calculatePercentageDifference(
        tradeBtcPrice,
        btcPriceForOfferWithState?.btcPrice?.BTC
      )

    return 0
  }, [tradeBtcPrice, btcPriceForOfferWithState, tradePriceType])

  const onFooterButtonPress = useCallback(() => {
    void dismissKeyboardAndResolveOnLayoutUpdate().then(() => {
      if (!navigation.isFocused()) return
      void saveLocalCalculatedAmountDataStateToMainState(session)().then(
        (success) => {
          if (success && navigation.isFocused()) {
            tradeChecklistExitNavigation()
          }
        }
      )
    })
  }, [
    navigation,
    session,
    saveLocalCalculatedAmountDataStateToMainState,
    tradeChecklistExitNavigation,
  ])

  useLayoutEffect(() => {
    void syncDataWithChatState(amountData)
  }, [amountData, syncDataWithChatState])

  return (
    <TradeChecklistItemPageLayout
      header={{
        title: t('tradeChecklist.calculateAmount.suggestAmount'),
      }}
      bottomButton={{
        disabled: saveButtonDisabled,
        onPress: onFooterButtonPress,
        text: isOtherSideAmountDataNewerThanMine
          ? t('common.accept')
          : t('common.save'),
        variant: isOtherSideAmountDataNewerThanMine ? 'secondary' : 'primary',
      }}
    >
      <TradeCalculator
        onPremiumOrDiscountPress={() => {
          navigation.navigate('PremiumOrDiscount')
        }}
      >
        {btcPricePercentageDifference !== undefined && (
          <InfoBox variant="default">
            {otherPersonPriceDifferenceText({
              t,
              locale,
              percentageDifference: btcPricePercentageDifference,
            })}
          </InfoBox>
        )}
      </TradeCalculator>
    </TradeChecklistItemPageLayout>
  )
}

export default CalculateAmountScreen
