import {
  type AmountData,
  type AvailableDateTimeOption,
  type MeetingLocationChatMessage,
  type TradeChecklistUpdate,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {type UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Array} from 'effect'
import {isLocationAccepted} from '../tradeChecklist/utils/location'
import {
  isPlaceKept,
  isSameAmount,
  type PlanValues,
  type TermKey,
  type TradePlan,
} from './plan'
import {
  exactOption,
  exactTimeOf,
  toOptions,
  upcomingOptions,
  type Day,
  type TimeOfDay,
} from './times'

export type DraftPlace = MeetingLocationChatMessage['data']

/** What I am putting together, by typing or by tapping. */
export interface Draft {
  readonly days?: readonly Day[]
  readonly time?: TimeOfDay
  readonly where?: DraftPlace
  readonly amount?: AmountData
  /** Their suggestions I do not want to answer yet. */
  readonly leftOut?: readonly TermKey[]
}
export const EMPTY_DRAFT: Draft = {}

export interface Reply {
  readonly agreeing: PlanValues
  readonly suggesting: PlanValues
}

export function draftOptions(
  {days, time}: Draft,
  now: number
): readonly AvailableDateTimeOption[] | undefined {
  if (!days || !time) return undefined
  const options = toOptions(days, time, now)
  return Array.isNonEmptyReadonlyArray(options) ? options : undefined
}

export function isDraftEmpty({days, time, where, amount}: Draft): boolean {
  return !days?.length && !time && !where && !amount
}

export function offeredToMe(plan: TradePlan, now: number): PlanValues {
  const theirs = <V>(
    open: {by: string; value: V} | undefined
  ): V | undefined => (open?.by === 'them' ? open.value : undefined)
  const when = upcomingOptions(theirs(plan.when.open) ?? [], now)
  return {
    when: Array.isNonEmptyReadonlyArray(when) ? when : undefined,
    where: theirs(plan.where.open)?.data,
    amount: theirs(plan.amount.open),
  }
}

export function hasValues({when, where, amount}: PlanValues): boolean {
  return !!when || !!where || !!amount
}

export function hasChoices({when, where}: PlanValues): boolean {
  return (!!when && exactTimeOf(when) === undefined) || !!where?.area
}

/** Exact things they suggest are part of my answer unless I leave them out. */
export function isTaken({leftOut}: Draft, key: TermKey): boolean {
  return !leftOut?.includes(key)
}

/**
 * At a live price the bitcoin or the cash moves all the time, so repeating one
 * of them means the same amount.
 */
function meansSameAmount(a: AmountData, b: AmountData): boolean {
  if (a.tradePriceType !== 'live' || b.tradePriceType !== 'live')
    return isSameAmount(a, b)
  return (
    a.currency === b.currency &&
    (a.feeAmount ?? 0) === (b.feeAmount ?? 0) &&
    (a.btcAmount === b.btcAmount || a.fiatAmount === b.fiatAmount)
  )
}

function isInside(
  time: UnixMilliseconds,
  options: readonly AvailableDateTimeOption[]
): boolean {
  return Array.some(options, ({from, to}) => from <= time && time <= to)
}

export function composeReply({
  draft,
  now,
  offered,
  plan,
  takesOffered,
}: {
  readonly draft: Draft
  readonly now: number
  readonly offered: PlanValues
  readonly plan: TradePlan
  /** False while typing: words only mean what they say. */
  readonly takesOffered: boolean
}): Reply {
  const takes = (key: TermKey): boolean => takesOffered && isTaken(draft, key)

  const startedWhen = !!draft.days?.length || !!draft.time
  const offeredTime = offered.when && exactTimeOf(offered.when)
  const when =
    draftOptions(draft, now) ??
    (!startedWhen && offeredTime !== undefined && takes('when')
      ? [exactOption(offeredTime)]
      : undefined)
  const time = when && exactTimeOf(when)
  const agreesWhen =
    time !== undefined && !!offered.when && isInside(time, offered.when)
  // Repeating what already counts says nothing new
  const repeatsWhen =
    time !== undefined && !plan.when.open && time === plan.when.agreed

  const where =
    draft.where ??
    (offered.where && !offered.where.area && takes('where')
      ? offered.where
      : undefined)
  const agreesWhere =
    !!where &&
    !!offered.where &&
    isLocationAccepted(
      {data: offered.where},
      {data: where, pickedFromArea: true}
    )
  const repeatsWhere =
    !!where &&
    !plan.where.open &&
    !!plan.where.agreed &&
    isPlaceKept(plan.where.agreed.data, where)

  const amount = draft.amount ?? (takes('amount') ? offered.amount : undefined)
  const agreesAmount =
    !!amount && !!offered.amount && meansSameAmount(amount, offered.amount)
  const repeatsAmount =
    !!amount &&
    !plan.amount.open &&
    !!plan.amount.agreed &&
    meansSameAmount(amount, plan.amount.agreed)

  return {
    agreeing: {
      when: agreesWhen ? when : undefined,
      where: agreesWhere ? where : undefined,
      amount: agreesAmount ? amount : undefined,
    },
    suggesting: {
      when: agreesWhen || repeatsWhen ? undefined : when,
      where: agreesWhere || repeatsWhere ? undefined : where,
      amount: agreesAmount || repeatsAmount ? undefined : amount,
    },
  }
}

export function isReplyEmpty({agreeing, suggesting}: Reply): boolean {
  return !hasValues(agreeing) && !hasValues(suggesting)
}

export function replyToUpdate(
  {agreeing, suggesting}: Reply,
  offered: PlanValues,
  timestamp: UnixMilliseconds
): TradeChecklistUpdate {
  const pickedTime = agreeing.when && exactTimeOf(agreeing.when)
  const where = agreeing.where ?? suggesting.where
  // Accepting has to repeat their amount exactly, older apps compare all of it
  const amount = agreeing.amount ? offered.amount : suggesting.amount
  return {
    ...(pickedTime !== undefined
      ? {dateAndTime: {picks: {dateTime: pickedTime}, timestamp}}
      : suggesting.when
        ? {
            dateAndTime: {suggestions: [...suggesting.when], timestamp},
          }
        : {}),
    ...(where
      ? {
          location: {
            data: where,
            timestamp,
            ...(agreeing.where && offered.where?.area
              ? {pickedFromArea: true}
              : {}),
          },
        }
      : {}),
    ...(amount ? {amount: {...amount, timestamp}} : {}),
  }
}

/** What stays when I turn down every change they ask for. */
export function agreedInsteadOfChanges({
  when,
  where,
  amount,
}: TradePlan): PlanValues {
  return {
    when:
      when.open?.by === 'them' && when.agreed !== undefined
        ? [exactOption(when.agreed)]
        : undefined,
    where: where.open?.by === 'them' ? where.agreed?.data : undefined,
    amount: amount.open?.by === 'them' ? amount.agreed : undefined,
  }
}

/** Repeating what was agreed turns down a change of it. */
export function keepAgreedUpdate(
  plan: TradePlan,
  timestamp: UnixMilliseconds
): TradeChecklistUpdate {
  return replyToUpdate(
    {agreeing: {}, suggesting: agreedInsteadOfChanges(plan)},
    {},
    timestamp
  )
}
