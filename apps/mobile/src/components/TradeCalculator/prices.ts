import {type CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {
  type AmountData,
  type TradePriceType,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {
  atom,
  type ExtractAtomValue,
  type Getter,
  type SetStateAction,
} from 'jotai'
import {
  btcPriceDataAtom,
  createBtcPriceForCurrencyAtom,
  refreshBtcPriceActionAtom,
} from '../../state/currentBtcPriceAtoms'
import {parentChatAtomAtom} from '../../state/tradeChecklist/atoms/fromChatAtoms'
import {
  convertCalculatorCurrency,
  initialCalculatorState,
  isValidPrice,
  recalculateOppositeSide,
  resolveEffectiveBtcPrice,
  type CalculatorState,
} from './helpers'

const formAtom = atom<{
  readonly state: CalculatorState
  readonly livePrice?: number
  readonly conversionBasis?: {
    readonly fiat: Pick<
      CalculatorState,
      'fiatCurrency' | 'fixedBtcPrice' | 'fiatInput'
    >
    readonly market?: number
  }
}>({state: initialCalculatorState})
interface CalculatorSession {
  readonly chat?: ExtractAtomValue<typeof parentChatAtomAtom>
  readonly quote?: AmountData
}
const sessionAtom = atom<CalculatorSession>({})
export const activeCalculatorSessionAtom = atom((get) => {
  const session = get(sessionAtom)
  return !session.chat || session.chat === get(parentChatAtomAtom)
    ? session
    : undefined
})

export const btcPriceCurrencyAtom = atom(
  (get) => get(formAtom).state.fiatCurrency ?? 'USD'
)
export const btcPriceForOfferWithStateAtom =
  createBtcPriceForCurrencyAtom(btcPriceCurrencyAtom)

export function getLiveBtcPrice(get: Getter): number | undefined {
  return get(btcPriceForOfferWithStateAtom)?.btcPrice?.BTC
}

export const calculatorStateAtom = atom(
  (get) => {
    const {state, livePrice} = get(formAtom)
    const currentPrice = getLiveBtcPrice(get)
    return state.priceSource === 'live' &&
      currentPrice &&
      currentPrice !== livePrice
      ? recalculateOppositeSide(state, currentPrice)
      : state
  },
  (get, set, update: SetStateAction<CalculatorState>, edit?: 'displayOnly') => {
    const state =
      typeof update === 'function' ? update(get(calculatorStateAtom)) : update
    const livePrice =
      get(btcPriceDataAtom)[state.fiatCurrency ?? 'USD']?.btcPrice?.BTC
    const previous = get(formAtom)
    set(formAtom, {
      state,
      conversionBasis:
        edit === 'displayOnly' && livePrice === previous.livePrice
          ? previous.conversionBasis
          : undefined,
      livePrice:
        livePrice ??
        (state.btcInput &&
        state.fiatInput &&
        state.fiatCurrency === previous.state.fiatCurrency
          ? previous.livePrice
          : undefined),
    })
  }
)

export const tradeBtcPriceAtom = atom(
  (get) =>
    resolveEffectiveBtcPrice(get(calculatorStateAtom), getLiveBtcPrice(get))
      .price ?? 0
)

const latestRefreshAtom = atom<symbol | undefined>(undefined)

export const refreshCurrentBtcPriceActionAtom = atom(
  null,
  (get, set, reason?: 'freeze' | 'manual') => {
    const session = get(activeCalculatorSessionAtom)
    const currency = get(btcPriceCurrencyAtom)
    const request = Symbol('price refresh')
    set(latestRefreshAtom, request)
    return async () => {
      if (!session) return
      const eur =
        session.chat && currency !== 'EUR'
          ? set(refreshBtcPriceActionAtom, 'EUR')()
          : undefined
      await set(refreshBtcPriceActionAtom, currency, reason === 'manual')()
      if (
        get(activeCalculatorSessionAtom) === session &&
        get(latestRefreshAtom) === request &&
        get(btcPriceCurrencyAtom) === currency
      ) {
        const current = get(calculatorStateAtom)
        const livePrice = getLiveBtcPrice(get)
        if (
          current.priceSource !== 'live' &&
          livePrice &&
          (current.fixedBtcPrice === undefined ||
            (reason === 'freeze' && current.priceSource === 'frozen'))
        ) {
          set(
            calculatorStateAtom,
            recalculateOppositeSide(
              {...current, fixedBtcPrice: livePrice},
              livePrice
            )
          )
        }
      }
      await eur
    }
  }
)

const pendingCurrencyChangeAtom = atom<symbol | undefined>(undefined)
export const changingFiatCurrencyAtom = atom(
  (get) => !!get(pendingCurrencyChangeAtom)
)

export const startCalculatorSessionActionAtom = atom(
  null,
  (get, set, state: CalculatorState, session: CalculatorSession) => {
    set(pendingCurrencyChangeAtom, undefined)
    set(sessionAtom, session)
    set(formAtom, {
      state,
      livePrice:
        get(btcPriceDataAtom)[state.fiatCurrency ?? 'USD']?.btcPrice?.BTC ??
        (state.btcInput && state.fiatInput
          ? session.quote?.btcPrice
          : undefined),
    })
    return set(refreshCurrentBtcPriceActionAtom)()
  }
)

export const setFormDataBasedOnBtcPriceTypeActionAtom = atom(
  null,
  (get, set, priceSource: TradePriceType) => {
    const state = get(calculatorStateAtom)
    const livePrice = getLiveBtcPrice(get)
    set(
      calculatorStateAtom,
      recalculateOppositeSide(
        {
          ...state,
          priceSource,
          fixedBtcPrice:
            priceSource === 'frozen'
              ? livePrice
              : priceSource === 'live'
                ? undefined
                : state.fixedBtcPrice,
        },
        livePrice
      )
    )
    return set(
      refreshCurrentBtcPriceActionAtom,
      priceSource === 'frozen' ? 'freeze' : undefined
    )()
  }
)

export const updateFiatCurrencyActionAtom = atom(
  null,
  async (
    get,
    set,
    currency: CurrencyCode
  ): Promise<'unavailable' | undefined> => {
    const from = get(btcPriceCurrencyAtom)
    const session = get(activeCalculatorSessionAtom)
    if (!session || from === currency) {
      set(pendingCurrencyChangeAtom, undefined)
      return
    }

    const request = Symbol('currency change')
    set(pendingCurrencyChangeAtom, request)
    try {
      // Checklist limits also need EUR, independently of the trade's two currencies.
      if (session.chat && from !== 'EUR' && currency !== 'EUR')
        void set(refreshBtcPriceActionAtom, 'EUR')()
      // For a live quote the displayed source rate already prices the BTC on
      // screen. Repricing that leg first could change a fiat-entered BTC amount.
      const hasLiveQuote =
        get(calculatorStateAtom).priceSource === 'live' &&
        isValidPrice(getLiveBtcPrice(get))
      const [sourceReady, targetReady] = await Promise.all([
        hasLiveQuote || set(refreshBtcPriceActionAtom, from)(),
        set(refreshBtcPriceActionAtom, currency)(),
      ])
      if (
        get(pendingCurrencyChangeAtom) !== request ||
        get(activeCalculatorSessionAtom) !== session
      )
        return
      const rates = get(btcPriceDataAtom)
      const fromMarket = sourceReady ? rates[from]?.btcPrice?.BTC : undefined
      const toMarket = rates[currency]?.btcPrice?.BTC
      if (!targetReady || !isValidPrice(toMarket)) return 'unavailable'

      // Convert from the last edit across successive picks so display rounding
      // in an intermediate currency never accumulates into the deal.
      const form = get(formAtom)
      const draft = get(calculatorStateAtom)
      const {fiatCurrency, fixedBtcPrice, fiatInput} = draft
      const basis = (isValidPrice(fromMarket) && form.livePrice === fromMarket
        ? form.conversionBasis
        : undefined) ?? {
        fiat: {fiatCurrency, fixedBtcPrice, fiatInput},
        market: fromMarket,
      }
      const state = convertCalculatorCurrency(
        {...draft, ...basis.fiat},
        currency,
        basis.market,
        toMarket
      )
      if (!state) return 'unavailable'
      set(formAtom, {state, livePrice: toMarket, conversionBasis: basis})
    } finally {
      if (get(pendingCurrencyChangeAtom) === request)
        set(pendingCurrencyChangeAtom, undefined)
    }
  }
)
