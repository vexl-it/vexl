import {
  type AmountData,
  type AvailableDateTimeOption,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {Array, pipe} from 'effect'
import {DateTime} from 'luxon'
import {applyFee} from '../../components/TradeCalculator/helpers'
import {formatFullCurrencyAmount} from '../../utils/localization/currency'
import {
  formatDate,
  formatDecimal,
  formatPercent,
  formatTime,
  type FormattingLocale,
} from '../../utils/localization/formatting'
import {type TFunction} from '../../utils/localization/I18nProvider'
import {DECIMALS_FOR_BTC_VALUE} from '../currentBtcPriceAtoms'
import {type PlanValues} from './plan'
import {
  dayOf,
  dayToMillis,
  daysFrom,
  momentOf,
  slotsOf,
  timeOfDayOf,
  type Day,
  type TimeOfDay,
} from './times'

const NO_BREAK_SPACE = '\u00A0'

export interface PlanVoice {
  readonly t: TFunction
  readonly locale: FormattingLocale
  readonly now: number
  /** Amounts say their price only when it is not the one from the offer. */
  readonly offerFee: number
}

export function dayLabel(day: Day, {locale, now, t}: PlanVoice): string {
  const [today, tomorrow] = daysFrom(now, 2)
  if (day === today) return t('tradePlan.today')
  if (day === tomorrow) return t('tradePlan.tomorrow')
  // Days are listed with commas, so there is none inside "Fri Jan 1"
  return formatDate(dayToMillis(day), locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).replace(/[,،]\s/, ' ')
}

/** Words such as "today" are lowercase because they usually stand in a sentence. */
export function capitalize(label: string, {locale}: PlanVoice): string {
  const [first = '', ...rest] = [...label]
  return `${first.toLocaleUpperCase(locale)}${rest.join('')}`
}

export function daysLabel(days: readonly Day[], voice: PlanVoice): string {
  const [first, ...rest] = days
  const last = rest.at(-1)
  if (first === undefined) return ''
  if (last === undefined) return dayLabel(first, voice)

  const isConsecutive =
    DateTime.fromISO(first)
      .plus({days: days.length - 1})
      .toFormat('yyyy-MM-dd') === last
  return isConsecutive && days.length > 2
    ? voice.t('tradePlan.dayRange', {
        from: dayLabel(first, voice),
        to: dayLabel(last, voice),
      })
    : pipe(
        days,
        Array.map((day) => dayLabel(day, voice)),
        Array.join(voice.t('tradePlan.listSeparator'))
      )
}

export function timeLabel(
  {from, to}: TimeOfDay,
  {locale, now}: PlanVoice
): string {
  const today = dayOf(now)
  const label = (minutes: number): string =>
    formatTime(momentOf(today, minutes), locale)
  return from === to ? label(from) : `${label(from)}–${label(to)}`
}

export function whenLabel(
  options: readonly AvailableDateTimeOption[],
  voice: PlanVoice
): string {
  const slots = slotsOf(options)
  const days = pipe(
    slots,
    Array.map(({from}) => dayOf(from)),
    Array.dedupe
  )
  const times = pipe(
    slots,
    Array.map((slot) => timeLabel(timeOfDayOf(slot), voice)),
    Array.dedupe
  )
  const time = times[0]
  // Different hours on each day would not fit, the days are what matters first
  return time !== undefined && times.length === 1
    ? voice.t('tradePlan.whenLabel', {days: daysLabel(days, voice), time})
    : daysLabel(days, voice)
}

/** The first part of an address that has a name in it, not just a number. */
export function shortAddress(address: string): string {
  const parts = address.split(/,\s*/)
  const named = parts.findIndex((part) => /\p{L}/u.test(part))
  return parts.slice(0, named + 1).join(', ') || address
}

export function placeName({
  address,
  area,
}: NonNullable<PlanValues['where']>): string {
  return area?.name ?? shortAddress(address)
}

export function placeLabel(
  place: NonNullable<PlanValues['where']>,
  {t}: PlanVoice
): string {
  if (place.area) return t('tradePlan.place.around', {place: placeName(place)})
  return place.note ? `${placeName(place)} (${place.note})` : placeName(place)
}

function priceLabel(
  {btcPrice, currency, feeAmount = 0, tradePriceType}: AmountData,
  {locale, t}: PlanVoice
): string {
  if (tradePriceType !== 'live' && btcPrice && currency)
    return t('tradePlan.price.locked', {
      price: formatFullCurrencyAmount(
        currency,
        applyFee(btcPrice, feeAmount),
        locale
      ),
    })
  if (feeAmount === 0) return t('tradePlan.price.market')
  const percent = formatPercent(feeAmount / 100, locale, {
    maximumFractionDigits: 2,
  })
  return t('tradePlan.price.difference', {
    percent: feeAmount > 0 ? `+${percent}` : percent,
  })
}

function hasOfferPrice(
  {feeAmount = 0, tradePriceType}: AmountData,
  {offerFee}: PlanVoice
): boolean {
  return tradePriceType === 'live' && feeAmount === offerFee
}

function btcLabel(
  btcAmount: number,
  {locale}: PlanVoice,
  precision: Intl.NumberFormatOptions = {
    maximumFractionDigits: DECIMALS_FOR_BTC_VALUE,
  }
): string {
  return `${formatDecimal(btcAmount, locale, precision)} BTC`
}

export function cashLabel(
  {btcAmount, currency, feeAmount = 0, fiatAmount}: AmountData,
  voice: PlanVoice
): string {
  const label =
    currency && fiatAmount !== undefined
      ? formatFullCurrencyAmount(
          currency,
          applyFee(fiatAmount, feeAmount),
          voice.locale
        )
      : btcLabel(btcAmount ?? 0, voice)
  return label.replaceAll(' ', NO_BREAK_SPACE)
}

export function amountLabel(amount: AmountData, voice: PlanVoice): string {
  const cash = cashLabel(amount, voice)
  return hasOfferPrice(amount, voice)
    ? cash
    : voice.t('tradePlan.amountWithPrice', {
        amount: cash,
        price: priceLabel(amount, voice),
      })
}

/** What an amount does not say itself: the bitcoin, and the price of the offer. */
export function amountDetail(amount: AmountData, voice: PlanVoice): string {
  return pipe(
    [
      amount.btcAmount
        ? amount.tradePriceType === 'live'
          ? `≈ ${btcLabel(amount.btcAmount, voice, {maximumSignificantDigits: 4})}`
          : btcLabel(amount.btcAmount, voice)
        : undefined,
      hasOfferPrice(amount, voice) ? priceLabel(amount, voice) : undefined,
    ],
    Array.filter((part) => part !== undefined),
    Array.join(voice.t('tradePlan.listSeparator'))
  )
}

export function valuesLabel(
  {when, where, amount}: PlanValues,
  voice: PlanVoice
): string {
  return pipe(
    [
      when && whenLabel(when, voice),
      where && placeLabel(where, voice),
      amount && amountLabel(amount, voice),
    ],
    Array.filter((label) => label !== undefined),
    Array.join(voice.t('tradePlan.listSeparator'))
  )
}

/** The part of the address that is not in its name. */
function addressDetail(
  place: NonNullable<PlanValues['where']>
): string | undefined {
  const name = placeName(place)
  return place.area || !place.address.startsWith(name)
    ? undefined
    : place.address.slice(name.length).replace(/^,\s*/, '') || undefined
}

/** What stands next to a single item of the plan. */
export function detailLabel(
  {where, amount}: PlanValues,
  voice: PlanVoice
): string | undefined {
  if (where) return addressDetail(where)
  return amount && amountDetail(amount, voice)
}

/** Without the note, for buttons and the header. */
export function shortValuesLabel(values: PlanValues, voice: PlanVoice): string {
  const {where} = values
  return valuesLabel(
    {...values, where: where && {...where, note: undefined}},
    voice
  )
}
