import {type AmountData} from '@vexl-next/domain/src/general/tradeChecklist'
import {effectToTaskEither} from '@vexl-next/resources-utils/src/effect-helpers/TaskEitherConverter'
import {Effect} from 'effect'
import * as T from 'fp-ts/Task'
import * as TE from 'fp-ts/TaskEither'
import {pipe} from 'fp-ts/function'
import {atom} from 'jotai'
import {btcPriceDataAtom} from '../../../../state/currentBtcPriceAtoms'
import {
  originOfferAtom,
  tradeChecklistAmountDataAtom,
  tradeOrOriginOfferCurrencyAtom,
} from '../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {updatesToBeSentAtom} from '../../../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import {translationAtom} from '../../../../utils/localization/I18nProvider'
import {
  computeMaxAmountForCurrency,
  MAX_AMOUNT_EUR,
} from '../../../../utils/localization/currency'
import {formatDecimal} from '../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../utils/localization/formattingLocaleAtom'
import {shouldShowFeeLabelForListing} from '../../../../utils/offerAmountDetails'
import {globalDialogAtom} from '../../../GlobalDialog'
import {
  btcPriceForOfferWithStateAtom,
  calculatorStateAtom,
  refreshCurrentBtcPriceActionAtom,
  selectedCurrencyCodeAtom,
  tradePriceTypeAtom,
} from '../../../TradeCalculator/atoms'
import {
  cancelFee,
  formatSavedBtcAmountFromBtcUnit,
  parseNormalizedInput,
  recalculateOppositeSide,
  resolveEffectiveBtcPrice,
  type CalculatorState,
} from '../../../TradeCalculator/helpers'
import {addAmountActionAtom} from '../../atoms/updatesToBeSentAtom'

export {applyFeeOnFeeChangeActionAtom} from '../../../TradeCalculator/atoms'

export const offerTypeAtom = atom((get) => {
  const offerForTradeChecklist = get(originOfferAtom)
  return offerForTradeChecklist?.offerInfo?.publicPart?.offerType
})

export const isMineOfferAtom = atom((get) => {
  const offerForTradeChecklist = get(originOfferAtom)
  return !!offerForTradeChecklist?.ownershipInfo
})

export const saveButtonDisabledAtom = atom((get) => {
  const {btcInput, fiatInput} = get(calculatorStateAtom)

  return !btcInput || !fiatInput
})

export const isOtherSideAmountDataNewerThanMineAtom = atom((get) => {
  const tradeChecklistAmountData = get(tradeChecklistAmountDataAtom)
  const calculatorState = get(calculatorStateAtom)
  const fiatAmountWithoutFee = Math.round(
    cancelFee(
      parseNormalizedInput(calculatorState.fiatInput),
      calculatorState.feeAmount
    )
  )
  const otherSideTimestampIsGreater =
    (tradeChecklistAmountData.received?.timestamp ?? 0) >
    (tradeChecklistAmountData.sent?.timestamp ?? 0)
  const tradePriceTypeForPayload =
    get(tradePriceTypeAtom) === 'custom' ? 'your' : get(tradePriceTypeAtom)
  const tradePriceTypeDiffers =
    tradePriceTypeForPayload !==
    tradeChecklistAmountData.received?.tradePriceType
  const btcAmountDiffers =
    formatSavedBtcAmountFromBtcUnit(
      calculatorState.btcInput,
      calculatorState.btcUnit
    ) !== tradeChecklistAmountData.received?.btcAmount
  const fiatAmountDiffers =
    fiatAmountWithoutFee !== tradeChecklistAmountData.received?.fiatAmount
  const feeDiffers =
    calculatorState.feeAmount !== tradeChecklistAmountData.received?.feeAmount

  return (
    otherSideTimestampIsGreater &&
    !get(updatesToBeSentAtom).amount &&
    !tradePriceTypeDiffers &&
    !btcAmountDiffers &&
    !fiatAmountDiffers &&
    !feeDiffers
  )
})

export const syncDataWithChatStateActionAtom = atom(
  null,
  (get, set, data: AmountData | undefined) =>
    Effect.sync(() => {
      const amount = get(updatesToBeSentAtom).amount ?? data
      const offer = get(originOfferAtom)?.offerInfo.publicPart
      const offerFee = shouldShowFeeLabelForListing(offer?.listingType)
        ? offer?.feeAmount
        : undefined
      const feeAmount = (amount ? amount.feeAmount : offerFee) ?? 0
      const currency = amount?.currency ?? get(tradeOrOriginOfferCurrencyAtom)
      const livePrice = get(btcPriceDataAtom)[currency ?? 'USD']?.btcPrice?.BTC
      const priceSource = amount?.tradePriceType ?? 'live'
      const hydrated: CalculatorState = {
        ...get(calculatorStateAtom),
        feeAmount,
        premiumOrDiscountEnabled: feeAmount !== 0,
        fiatCurrency: currency,
        priceSource,
        fixedBtcPrice:
          priceSource === 'live' ? undefined : (amount?.btcPrice ?? livePrice),
        btcInput: String(amount?.btcAmount ?? ''),
        fiatInput: '',
        btcUnit: 'BTC',
        lastEditedSide: 'btc',
      }
      set(calculatorStateAtom, recalculateOppositeSide(hydrated, livePrice))
      return hydrated
    }).pipe(
      Effect.tap(() => Effect.promise(set(refreshCurrentBtcPriceActionAtom))),
      Effect.map((hydrated) => {
        if (
          hydrated.priceSource === 'live' ||
          hydrated.fixedBtcPrice !== undefined
        )
          return

        const latest = get(calculatorStateAtom)
        const refreshedPrice = get(btcPriceForOfferWithStateAtom)?.btcPrice?.BTC
        if (
          latest.priceSource === hydrated.priceSource &&
          latest.fiatCurrency === hydrated.fiatCurrency &&
          latest.fixedBtcPrice === undefined &&
          refreshedPrice !== undefined
        ) {
          set(
            calculatorStateAtom,
            recalculateOppositeSide(
              {...latest, fixedBtcPrice: refreshedPrice},
              refreshedPrice
            )
          )
        }
      })
    )
)

export const saveLocalCalculatedAmountDataStateToMainStateActionAtom = atom(
  null,
  (get, set) => {
    const {t} = get(translationAtom)
    const locale = get(formattingLocaleAtom)
    const calculatorState = get(calculatorStateAtom)
    const tradePriceType = calculatorState.priceSource
    const btcAmount = formatSavedBtcAmountFromBtcUnit(
      calculatorState.btcInput,
      calculatorState.btcUnit
    )
    const fiatAmount = parseNormalizedInput(calculatorState.fiatInput)
    const feeAmount = calculatorState.feeAmount
    const btcPrice =
      resolveEffectiveBtcPrice(
        calculatorState,
        get(btcPriceForOfferWithStateAtom)?.btcPrice?.BTC
      ).price ?? 0
    const currency = get(selectedCurrencyCodeAtom)

    const fiatAmountWithoutFee = Math.round(cancelFee(fiatAmount, feeAmount))

    const btcPriceData = get(btcPriceDataAtom)
    const maxAmount =
      computeMaxAmountForCurrency({
        btcPriceInCurrency: currency
          ? btcPriceData[currency]?.btcPrice?.BTC
          : undefined,
        btcPriceInEur: btcPriceData.EUR?.btcPrice?.BTC,
      }) ?? MAX_AMOUNT_EUR
    if (currency && fiatAmount > maxAmount) {
      return pipe(
        set(globalDialogAtom, {
          title: t('tradeChecklist.calculateAmount.exceededTransactionLimit'),
          subtitle: t(
            'tradeChecklist.calculateAmount.transactionLimitForSelectedCurrency',
            {
              amount: formatDecimal(maxAmount, locale, {
                maximumFractionDigits: 0,
              }),
              currency,
            }
          ),
          positiveButtonText: t('common.close'),
        }).pipe(effectToTaskEither),
        TE.match(
          () => {
            return false
          },
          () => {
            return false
          }
        )
      )
    } else {
      set(addAmountActionAtom, {
        tradePriceType: tradePriceType === 'custom' ? 'your' : tradePriceType,
        btcAmount,
        fiatAmount: fiatAmountWithoutFee,
        feeAmount,
        btcPrice,
        currency,
      })

      return T.of(true)
    }
  }
)
