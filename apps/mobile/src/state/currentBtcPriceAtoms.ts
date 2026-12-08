import {BtcPriceDataWithState} from '@vexl-next/domain/src/general/btcPrice'
import {CurrencyCode} from '@vexl-next/domain/src/general/currency.brand'
import {unixMillisecondsNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {effectToTaskEither} from '@vexl-next/resources-utils/src/effect-helpers/TaskEitherConverter'
import {Effect, Schema} from 'effect'
import {pipe} from 'fp-ts/lib/function'
import * as T from 'fp-ts/Task'
import * as TE from 'fp-ts/TaskEither'
import {atom, type Atom, type PrimitiveAtom, type Setter} from 'jotai'
import {focusAtom} from 'jotai-optics'
import {apiAtom} from '../api'
import {atomWithParsedMmkvStorage} from '../utils/atomUtils/atomWithParsedMmkvStorage'
import {
  computeMaxAmountForCurrency,
  currencies,
} from '../utils/localization/currency'
import {defaultCurrencyAtom} from '../utils/preferences'
import reportError from '../utils/reportError'

export {SATOSHIS_IN_BTC} from '../utils/bitcoinAmounts'

const FETCH_LIMIT = 10 * 60 * 1000 // 10 minutes
const FETCH_TIMEOUT = 15 * 1000 // 15 seconds

const MarketBtcPrice = Schema.Finite.pipe(Schema.positive())
const isMarketBtcPrice = Schema.is(MarketBtcPrice)
const validateMarketBtcPrice = Schema.validate(MarketBtcPrice)

const PriceDataStored = Schema.Struct({
  data: Schema.partial(
    Schema.Record({key: CurrencyCode, value: BtcPriceDataWithState})
  ),
})
type PriceDataStored = typeof PriceDataStored.Type

const btcPriceMmkvAtom = atomWithParsedMmkvStorage(
  'brcPrice',
  {data: {}},
  PriceDataStored
)

export const btcPriceDataAtom: PrimitiveAtom<
  Partial<Record<CurrencyCode, BtcPriceDataWithState>>
> = focusAtom(btcPriceMmkvAtom, (p) => p.prop('data'))

export function createBtcPriceForCurrencyAtom(
  currencyStringOrAtom: CurrencyCode | Atom<CurrencyCode | undefined>
): Atom<BtcPriceDataWithState | undefined> {
  return atom((get): BtcPriceDataWithState | undefined => {
    const btcPriceData = get(btcPriceDataAtom)

    const currency = (() => {
      if (typeof currencyStringOrAtom === 'string') {
        return currencyStringOrAtom
      } else {
        return get(currencyStringOrAtom)
      }
    })()

    if (!currency) {
      return undefined
    }

    return btcPriceData[currency]
  })
}

export const btcPriceForSelectedCurrencyAtom =
  createBtcPriceForCurrencyAtom(defaultCurrencyAtom)

export function createBtcPricesReadyAtom(
  currencyStringOrAtom: CurrencyCode | Atom<CurrencyCode | undefined>
): Atom<boolean> {
  return atom((get): boolean => {
    const btcPriceData = get(btcPriceDataAtom)
    const currency =
      typeof currencyStringOrAtom === 'string'
        ? currencyStringOrAtom
        : get(currencyStringOrAtom)
    if (!currency) return false
    const currencyReady = btcPriceData[currency]?.state === 'success'
    const eurReady = currency === 'EUR' || btcPriceData.EUR?.state === 'success'
    return currencyReady && eurReady
  })
}

export function createBtcPricesLoadingAtom(
  currencyStringOrAtom: CurrencyCode | Atom<CurrencyCode | undefined>
): Atom<boolean> {
  return atom((get): boolean => {
    const btcPriceData = get(btcPriceDataAtom)
    const currency =
      typeof currencyStringOrAtom === 'string'
        ? currencyStringOrAtom
        : get(currencyStringOrAtom)
    if (!currency) return false

    const currencyLoading = btcPriceData[currency]?.state === 'loading'
    const eurLoading =
      currency !== 'EUR' && btcPriceData.EUR?.state === 'loading'
    return currencyLoading || eurLoading
  })
}

// Undefined until the rates are known - the EUR cap means nothing in other currencies.
export function createMaxAmountForCurrencyAtom(
  currencyStringOrAtom: CurrencyCode | Atom<CurrencyCode | undefined>
): Atom<number | undefined> {
  return atom((get): number | undefined => {
    const btcPriceData = get(btcPriceDataAtom)
    const currency =
      typeof currencyStringOrAtom === 'string'
        ? currencyStringOrAtom
        : get(currencyStringOrAtom)
    return computeMaxAmountForCurrency({
      btcPriceInCurrency: currency
        ? btcPriceData[currency]?.btcPrice?.BTC
        : undefined,
      btcPriceInEur: btcPriceData.EUR?.btcPrice?.BTC,
    })
  })
}

const fetchBtcPriceActionAtom = atom(
  undefined,
  (get, set, currency: CurrencyCode, forceRefresh?: boolean) => {
    const api = get(apiAtom)
    const fetchInfo = get(btcPriceDataAtom)[currency]
    if (
      !forceRefresh &&
      fetchInfo?.state === 'success' &&
      isMarketBtcPrice(fetchInfo.btcPrice.BTC) &&
      fetchInfo.lastRefreshAt + FETCH_LIMIT > unixMillisecondsNow()
    ) {
      return T.of(true)
    }

    set(btcPriceDataAtom, (prevState) => ({
      ...prevState,
      [currency]: {
        state: 'loading',
        btcPrice: prevState[currency]?.btcPrice ?? undefined,
      } satisfies BtcPriceDataWithState,
    }))

    return pipe(
      effectToTaskEither(
        api.btcExchangeRate.getExchangeRate({query: {currency}}).pipe(
          Effect.tap(({BTC}) => validateMarketBtcPrice(BTC)),
          Effect.timeout(FETCH_TIMEOUT)
        )
      ),
      TE.matchW(
        (l) => {
          reportError('warn', new Error('Error while fetching btc price'), {
            l,
          })

          set(btcPriceDataAtom, (prevState) => ({
            ...prevState,
            [currency]: {
              btcPrice: prevState[currency]?.btcPrice,
              state: 'error',
              error: l,
            },
          }))

          return false
        },
        (btcPrice) => {
          set(btcPriceDataAtom, (prevState) => ({
            ...prevState,
            [currency]: {
              btcPrice: {...btcPrice, BTC: btcPrice.BTC},
              state: 'success',
              lastRefreshAt: unixMillisecondsNow(),
            } satisfies BtcPriceDataWithState,
          }))

          return true
        }
      )
    )
  }
)

const pendingRatesAtom = atom<Partial<Record<CurrencyCode, Promise<boolean>>>>(
  {}
)

export const refreshBtcPriceActionAtom = atom(
  undefined,
  (
    get,
    set,
    currencyStringOrAtom: CurrencyCode | Atom<CurrencyCode | undefined>,
    forceRefresh?: boolean
  ) => {
    const currency =
      (typeof currencyStringOrAtom === 'string'
        ? currencyStringOrAtom
        : get(currencyStringOrAtom)) ?? currencies.USD.code
    return async () => {
      const pending = get(pendingRatesAtom)[currency]
      if (pending) return await pending
      const request = set(fetchBtcPriceActionAtom, currency, forceRefresh)()
      set(pendingRatesAtom, (rates) => ({...rates, [currency]: request}))
      try {
        return await request
      } finally {
        set(
          pendingRatesAtom,
          ({[currency]: completed, ...remaining}) => remaining
        )
      }
    }
  }
)

// Refresh the selected currency's BTC price plus EUR (needed as the anchor for
// the per-currency max-amount cap). The returned Effect resolves true only when
// all required prices are available.
export function refreshBtcPriceWithEurEffect(
  set: Setter,
  currency: CurrencyCode
): Effect.Effect<boolean> {
  const refreshCurrent = Effect.promise(
    set(refreshBtcPriceActionAtom, currency)
  )
  const refreshEur =
    currency !== 'EUR'
      ? Effect.promise(set(refreshBtcPriceActionAtom, 'EUR'))
      : Effect.succeed(true)
  return Effect.map(
    Effect.all([refreshCurrent, refreshEur], {concurrency: 'unbounded'}),
    ([current, eur]) => current && eur
  )
}
