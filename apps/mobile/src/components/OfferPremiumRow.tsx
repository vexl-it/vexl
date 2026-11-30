import {useNavigation} from '@react-navigation/native'
import {type OneOfferInState} from '@vexl-next/domain/src/general/offers'
import {DetailRow, InfoCircle} from '@vexl-next/ui'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useMemo, useState} from 'react'
import {
  createBtcPriceForCurrencyAtom,
  refreshBtcPriceActionAtom,
} from '../state/currentBtcPriceAtoms'
import {useTranslation} from '../utils/localization/I18nProvider'
import {LivePriceDialog} from './TradeCalculator/components/LivePriceDialog'

export function OfferPremiumRow({
  offer,
  label,
  value,
}: {
  readonly offer: OneOfferInState
  readonly label: string
  readonly value: string
}): React.JSX.Element {
  const {t} = useTranslation()
  const navigation = useNavigation()
  const [visible, setVisible] = useState(false)
  const {currency, feeAmount, offerType, amountBottomLimit, amountTopLimit} =
    offer.offerInfo.publicPart
  const price = useAtomValue(
    useMemo(() => createBtcPriceForCurrencyAtom(currency), [currency])
  )
  const refreshPrice = useSetAtom(refreshBtcPriceActionAtom)
  return (
    <>
      <DetailRow
        label={label}
        value={value}
        icon={InfoCircle}
        onPress={() => {
          setVisible(true)
          void refreshPrice(currency)()
        }}
      />
      <LivePriceDialog
        visible={visible}
        onClose={() => {
          setVisible(false)
        }}
        currency={currency}
        feeAmount={feeAmount}
        offerAmount={{amountBottomLimit, amountTopLimit}}
        price={price}
        description={t('tradeCalculator.offerNote')}
        actionLabel={t('tradeChecklist.options.CALCULATE_AMOUNT')}
        onAction={() => {
          setVisible(false)
          navigation.navigate('TradeCalculatorFlow', {
            screen: 'TradeCalculator',
            params: {
              currency,
              feeAmount,
              offerType: offer.ownershipInfo
                ? offerType
                : offerType === 'BUY'
                  ? 'SELL'
                  : 'BUY',
            },
          })
        }}
      />
    </>
  )
}
