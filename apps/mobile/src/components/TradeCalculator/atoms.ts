import {type CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {Effect} from 'effect'
import {atom, type SetStateAction} from 'jotai'
import React from 'react'
import getValueFromSetStateActionOfAtom from '../../utils/atomUtils/getValueFromSetStateActionOfAtom'
import {translationAtom} from '../../utils/localization/I18nProvider'
import {globalDialogAtom} from '../GlobalDialog'
import TradePriceTypeDialogContent, {
  type SelectableTradePriceType,
} from './components/TradePriceTypeDialogContent'
import {
  changeBtcInput,
  changeBtcUnit,
  changeFee,
  changeFiatInput,
  disableFee,
  normalizeInputString,
  parseNormalizedInput,
  recalculateOppositeSide,
  type CalculatorState,
} from './helpers'
import {
  btcPriceCurrencyAtom,
  calculatorStateAtom,
  getLiveBtcPrice,
} from './prices'

export {
  btcPriceCurrencyAtom,
  btcPriceForOfferWithStateAtom,
  calculatorStateAtom,
  refreshCurrentBtcPriceActionAtom,
  setFormDataBasedOnBtcPriceTypeActionAtom,
  tradeBtcPriceAtom,
  updateFiatCurrencyActionAtom,
} from './prices'
export const btcInputValueAtom = atom(
  (get) => get(calculatorStateAtom).btcInput
)
export const fiatInputValueAtom = atom(
  (get) => get(calculatorStateAtom).fiatInput
)
export const btcOrSatAtom = atom((get) => get(calculatorStateAtom).btcUnit)
export const tradePriceTypeAtom = atom(
  (get) => get(calculatorStateAtom).priceSource
)
export const feeAmountAtom = atom((get) => get(calculatorStateAtom).feeAmount)
export const premiumOrDiscountEnabledAtom = atom(
  (get) => get(calculatorStateAtom).premiumOrDiscountEnabled,
  (get, set, enabled: boolean | SetStateAction<boolean>) => {
    const state = get(calculatorStateAtom)
    const nextEnabled = getValueFromSetStateActionOfAtom(enabled)(
      () => state.premiumOrDiscountEnabled
    )

    set(
      calculatorStateAtom,
      nextEnabled
        ? {...state, premiumOrDiscountEnabled: true}
        : disableFee(state, getLiveBtcPrice(get))
    )
  }
)

export const amountInputsSwappedAtom = atom(
  (get) => get(calculatorStateAtom).inputsSwapped,
  (get, set, swapped: boolean | SetStateAction<boolean>) => {
    const state = get(calculatorStateAtom)
    const nextSwapped = getValueFromSetStateActionOfAtom(swapped)(
      () => state.inputsSwapped
    )

    set(
      calculatorStateAtom,
      {
        ...state,
        inputsSwapped: nextSwapped,
      },
      'displayOnly'
    )
  }
)

export const tradePriceTypeDialogDraftAtom =
  atom<SelectableTradePriceType>('live')

export const ownPriceAtom = atom(
  (get) => get(calculatorStateAtom).manualPriceInput,
  (get, set, input: string | undefined) => {
    set(
      calculatorStateAtom,
      {
        ...get(calculatorStateAtom),
        manualPriceInput: input ? normalizeInputString(input) : undefined,
      },
      'displayOnly'
    )
  }
)

export const ownPriceSaveButtonDisabledAtom = atom((get) => {
  const price = parseNormalizedInput(get(ownPriceAtom) ?? '')
  return !Number.isFinite(price) || price <= 0
})

export const applyFeeOnFeeChangeActionAtom = atom(
  null,
  (get, set, newFee: number) => {
    set(
      calculatorStateAtom,
      changeFee(get(calculatorStateAtom), newFee, getLiveBtcPrice(get))
    )
  }
)

export const saveYourPriceActionAtom = atom(
  null,
  (get, set, currency?: CurrencyCode) => {
    const state = get(calculatorStateAtom)
    if (get(ownPriceSaveButtonDisabledAtom)) return
    const fiatCurrency = currency ?? get(btcPriceCurrencyAtom)
    const manualPrice = state.manualPriceInput
    const nextState: CalculatorState = {
      ...state,
      fiatCurrency,
      priceSource: 'your',
      fixedBtcPrice: manualPrice
        ? parseNormalizedInput(manualPrice)
        : undefined,
    }

    set(
      calculatorStateAtom,
      recalculateOppositeSide(nextState, getLiveBtcPrice(get))
    )
  }
)

export const showTradePriceTypeDialogActionAtom = atom(null, (get, set) => {
  const {t} = get(translationAtom)
  const tradePriceType = get(tradePriceTypeAtom)
  const initialTradePriceType: SelectableTradePriceType =
    tradePriceType === 'custom'
      ? 'your'
      : tradePriceType === 'frozen' || tradePriceType === 'your'
        ? tradePriceType
        : 'live'

  set(tradePriceTypeDialogDraftAtom, initialTradePriceType)

  return Effect.map(
    set(globalDialogAtom, {
      title: t('tradeCalculator.orderTypes'),
      positiveButtonText: t('common.save'),
      children: React.createElement(TradePriceTypeDialogContent, {
        selectedTradePriceTypeAtom: tradePriceTypeDialogDraftAtom,
      }),
    }),
    (confirmed) => (confirmed ? get(tradePriceTypeDialogDraftAtom) : undefined)
  )
})

export const calculateFiatValueOnBtcAmountChangeActionAtom = atom(
  null,
  (get, set, btcAmount: string) => {
    set(
      calculatorStateAtom,
      changeBtcInput(get(calculatorStateAtom), btcAmount, getLiveBtcPrice(get))
    )
  }
)
export const calculateBtcValueOnFiatAmountChangeActionAtom = atom(
  null,
  (get, set, fiatAmount: string) => {
    set(
      calculatorStateAtom,
      changeFiatInput(
        get(calculatorStateAtom),
        fiatAmount,
        getLiveBtcPrice(get)
      )
    )
  }
)
export const switchBtcOrSatValueActionAtom = atom(null, (get, set) => {
  set(
    calculatorStateAtom,
    changeBtcUnit(get(calculatorStateAtom), getLiveBtcPrice(get)),
    'displayOnly'
  )
})
