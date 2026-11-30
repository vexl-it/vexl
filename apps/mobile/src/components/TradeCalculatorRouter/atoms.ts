import {type OfferType} from '@vexl-next/domain/src/general/offers'
import {atom} from 'jotai'
import {type TradeCalculatorStackParamsList} from '../../navigationTypes'
import {defaultCurrencyAtom} from '../../utils/preferences'
import {
  calculatorStateAtom,
  refreshCurrentBtcPriceActionAtom,
} from '../TradeCalculator/atoms'
import {initialCalculatorState} from '../TradeCalculator/helpers'

export const offerTypeAtom = atom<OfferType>('SELL')

export const resetTradeCalculatorStateActionAtom = atom(
  null,
  (get, set, params: TradeCalculatorStackParamsList['TradeCalculator']) => {
    const feeAmount = params?.feeAmount ?? 0
    set(offerTypeAtom, params?.offerType ?? 'SELL')
    set(calculatorStateAtom, {
      ...initialCalculatorState,
      fiatCurrency: params?.currency ?? get(defaultCurrencyAtom),
      feeAmount,
      premiumOrDiscountEnabled: feeAmount !== 0,
    })
    return set(refreshCurrentBtcPriceActionAtom)()
  }
)
