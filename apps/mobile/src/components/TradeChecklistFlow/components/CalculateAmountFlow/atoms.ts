import {type AmountData} from '@vexl-next/domain/src/general/tradeChecklist'
import {Effect} from 'effect'
import {atom, type ExtractAtomValue} from 'jotai'
import {
  btcPriceDataAtom,
  createMaxAmountForCurrencyAtom,
  refreshBtcPriceWithEurEffect,
} from '../../../../state/currentBtcPriceAtoms'
import {
  originOfferAtom,
  parentChatAtomAtom,
  tradeChecklistAmountDataAtom,
  tradeOrOriginOfferCurrencyAtom,
} from '../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {updatesToBeSentAtom} from '../../../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import {equalAmountQuotes} from '../../../../state/tradeChecklist/utils/amount'
import {translationAtom} from '../../../../utils/localization/I18nProvider'
import {MAX_AMOUNT_EUR} from '../../../../utils/localization/currency'
import {formatDecimal} from '../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../utils/localization/formattingLocaleAtom'
import {shouldShowFeeLabelForListing} from '../../../../utils/offerAmountDetails'
import {globalDialogAtom} from '../../../GlobalDialog'
import {parseNormalizedInput} from '../../../TradeCalculator/helpers'
import {
  activeCalculatorSessionAtom,
  btcPriceCurrencyAtom,
  calculatorStateAtom,
  changingFiatCurrencyAtom,
  getLiveBtcPrice,
  startCalculatorSessionActionAtom,
} from '../../../TradeCalculator/prices'
import {addAmountActionAtom} from '../../atoms/updatesToBeSentAtom'
import {openAmountQuote, quoteFromCalculator} from './quote'

export {applyFeeOnFeeChangeActionAtom} from '../../../TradeCalculator/atoms'

export const offerTypeAtom = atom(
  (get) => get(originOfferAtom)?.offerInfo?.publicPart?.offerType
)
export const isMineOfferAtom = atom(
  (get) => !!get(originOfferAtom)?.ownershipInfo
)

const draftQuoteAtom = atom((get) => {
  const session = get(activeCalculatorSessionAtom)
  return session?.chat && !get(changingFiatCurrencyAtom)
    ? quoteFromCalculator(
        get(calculatorStateAtom),
        getLiveBtcPrice(get),
        session.quote
      )
    : undefined
})
const savingAtom = atom(false)
export const saveButtonDisabledAtom = atom(
  (get) => !get(draftQuoteAtom) || get(savingAtom)
)

export const isOtherSideAmountDataNewerThanMineAtom = atom((get) => {
  const {received, sent} = get(tradeChecklistAmountDataAtom)
  const draft = get(draftQuoteAtom)
  return (
    !!received &&
    !!draft &&
    (!sent || received.timestamp >= sent.timestamp) &&
    !get(updatesToBeSentAtom).amount &&
    equalAmountQuotes(received, draft)
  )
})

export const syncDataWithChatStateActionAtom = atom(
  null,
  (get, set, data: AmountData | undefined) => {
    const amount = get(updatesToBeSentAtom).amount ?? data
    const offer = get(originOfferAtom)?.offerInfo.publicPart
    const currency =
      amount?.currency ?? get(tradeOrOriginOfferCurrencyAtom) ?? 'USD'
    return set(
      startCalculatorSessionActionAtom,
      openAmountQuote(
        amount,
        currency,
        shouldShowFeeLabelForListing(offer?.listingType)
          ? offer?.feeAmount
          : undefined,
        get(btcPriceDataAtom)[currency]?.btcPrice?.BTC
      ),
      {chat: get(parentChatAtomAtom), quote: amount}
    )
  }
)

const maxAmountAtom = createMaxAmountForCurrencyAtom(btcPriceCurrencyAtom)

export const saveLocalCalculatedAmountDataStateToMainStateActionAtom = atom(
  null,
  (get, set, session: ExtractAtomValue<typeof activeCalculatorSessionAtom>) =>
    async (): Promise<boolean> => {
      const pressedQuote = get(draftQuoteAtom)
      if (!pressedQuote || !session || get(savingAtom)) return false
      const currency = get(btcPriceCurrencyAtom)
      if (currency !== 'EUR' && get(maxAmountAtom) === undefined) {
        set(savingAtom, true)
        try {
          await Effect.runPromise(refreshBtcPriceWithEurEffect(set, currency))
        } finally {
          set(savingAtom, false)
        }
      }

      const quote = get(draftQuoteAtom)
      if (
        !quote ||
        !equalAmountQuotes(quote, pressedQuote) ||
        get(activeCalculatorSessionAtom) !== session
      )
        return false
      const maxAmount = currency === 'EUR' ? MAX_AMOUNT_EUR : get(maxAmountAtom)
      if (
        maxAmount !== undefined &&
        parseNormalizedInput(get(calculatorStateAtom).fiatInput) <= maxAmount
      ) {
        set(addAmountActionAtom, quote)
        return true
      }
      const {t} = get(translationAtom)
      await Effect.runPromise(
        Effect.either(
          set(globalDialogAtom, {
            title:
              maxAmount === undefined
                ? t('offerForm.exchangeRateUnavailable')
                : t('tradeChecklist.calculateAmount.exceededTransactionLimit'),
            subtitle:
              maxAmount === undefined
                ? undefined
                : t(
                    'tradeChecklist.calculateAmount.transactionLimitForSelectedCurrency',
                    {
                      amount: formatDecimal(
                        maxAmount,
                        get(formattingLocaleAtom),
                        {maximumFractionDigits: 0}
                      ),
                      currency,
                    }
                  ),
            positiveButtonText: t('common.close'),
          })
        )
      )
      return false
    }
)
