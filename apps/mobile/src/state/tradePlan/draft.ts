import {
  type AmountData,
  type AvailableDateTimeOption,
  type MeetingLocationChatMessage,
  type TradeChecklistUpdate,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {type UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Array, Struct} from 'effect'
import {isLocationAccepted} from '../tradeChecklist/utils/location'
import {type DraftAmount} from './amount'
import {
  isPlaceKept,
  isSameAmount,
  isSamePlace,
  type PlanValues,
  type TermKey,
  type TradePlan,
} from './plan'
import {
  exactOption,
  exactTimeOf,
  isInside,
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
  readonly amount?: DraftAmount
  /** Their suggestions I do not want to answer yet. */
  readonly leftOut?: readonly TermKey[]
}
const SATOSHI = 1e-8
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

/** At a live price the same cash is a bit more or less bitcoin every minute. */
function meansSameAmount(a: DraftAmount, b: AmountData): boolean {
  if (
    a.tradePriceType !== 'live' ||
    b.tradePriceType !== 'live' ||
    !a.btcAmount ||
    !b.btcAmount ||
    !a.btcPrice ||
    !b.btcPrice
  )
    return isSameAmount(a, b)
  return (
    a.currency === b.currency &&
    (a.feeAmount ?? 0) === (b.feeAmount ?? 0) &&
    a.fiatAmount === b.fiatAmount &&
    (a.isCash
      ? // The stored cash is rounded, this one is exact up to one satoshi
        Math.abs(a.btcAmount * a.btcPrice - b.btcAmount * b.btcPrice) <=
        SATOSHI * Math.max(a.btcPrice, b.btcPrice)
      : a.btcAmount === b.btcAmount)
  )
}

export function composeReply({
  draft,
  now,
  offered,
  plan,
  standing,
  takesOffered,
}: {
  readonly draft: Draft
  readonly now: number
  readonly offered: PlanValues
  readonly plan: TradePlan
  /** Also what they said before I turned it down, which I can still accept. */
  readonly standing: PlanValues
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
  const repeatsWhere =
    !!where &&
    (offered.where
      ? isSamePlace(offered.where, where)
      : !plan.where.open &&
        !!plan.where.agreed &&
        isPlaceKept(plan.where.agreed.data, where))
  const agreesWhere =
    !!where &&
    !!standing.where &&
    !(repeatsWhere && !offered.where) &&
    isLocationAccepted(
      {data: standing.where},
      {data: where, pickedFromArea: true}
    )

  const amount: DraftAmount | undefined =
    draft.amount ?? (takes('amount') ? offered.amount : undefined)
  const repeatsAmount =
    !!amount &&
    !plan.amount.open &&
    !!plan.amount.agreed &&
    meansSameAmount(amount, plan.amount.agreed)
  const agreesAmount =
    !!amount &&
    !!standing.amount &&
    !repeatsAmount &&
    meansSameAmount(amount, standing.amount)

  return {
    agreeing: {
      when: agreesWhen ? when : undefined,
      where: agreesWhere ? where : undefined,
      // Accepting has to repeat their amount exactly, older apps compare all of it
      amount: agreesAmount ? standing.amount : undefined,
    },
    suggesting: {
      when: agreesWhen || repeatsWhen ? undefined : when,
      where: agreesWhere || repeatsWhere ? undefined : where,
      amount:
        !amount || agreesAmount || repeatsAmount
          ? undefined
          : Struct.omit(amount, 'isCash'),
    },
  }
}

export function isReplyEmpty({agreeing, suggesting}: Reply): boolean {
  return !hasValues(agreeing) && !hasValues(suggesting)
}

export function replyToUpdate(
  {agreeing, suggesting}: Reply,
  standing: PlanValues,
  timestamp: UnixMilliseconds
): TradeChecklistUpdate {
  const pickedTime = agreeing.when && exactTimeOf(agreeing.when)
  const where = agreeing.where ?? suggesting.where
  const amount = agreeing.amount ?? suggesting.amount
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
            ...(agreeing.where && standing.where?.area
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
