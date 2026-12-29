import {type ChatMessageId} from '@vexl-next/domain/src/general/messaging'
import {
  type AmountChatMessage,
  type AmountData,
  type AvailableDateTimeOption,
  type DateTimeChatMessage,
  type MeetingLocationChatMessage,
  type NetworkData,
  type TradeChecklistUpdate,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {type UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Array} from 'effect'
import {deepEqual} from 'fast-equals'
import {
  type ChatMessageWithState,
  type ChatTransientMessageId,
} from '../chat/domain'
import {isLocationAccepted} from '../tradeChecklist/utils/location'
import {exactOption, exactTimeOf, isInside, possibleOptions} from './times'

type Side = 'me' | 'them'
export type TermKey = 'when' | 'where' | 'amount'
export const TERM_KEYS: readonly TermKey[] = ['when', 'where', 'amount']

/**
 * `agreed` keeps counting while a change of it is `open`. The latest suggestion
 * replaces the previous one, so there is always exactly one side to answer.
 */
interface Term<Agreed, Suggested> {
  readonly agreed?: Agreed
  readonly open?: {readonly by: Side; readonly value: Suggested}
}
type WhenTerm = Term<UnixMilliseconds, readonly AvailableDateTimeOption[]>
type WhereTerm = Term<MeetingLocationChatMessage, MeetingLocationChatMessage>
type AmountTerm = Term<AmountChatMessage, AmountChatMessage>

export interface TradePlan {
  readonly when: WhenTerm
  readonly where: WhereTerm
  readonly amount: AmountTerm
  readonly network?: NetworkData
}

export interface PlanValues {
  readonly when?: readonly AvailableDateTimeOption[]
  readonly where?: MeetingLocationChatMessage['data']
  readonly amount?: AmountData
}

/** What one message changed, for showing it in the chat. */
interface PlanEvent {
  readonly suggested: PlanValues
  readonly agreed: PlanValues
  /** Repeated what was agreed, which turns down a change. */
  readonly kept: PlanValues
  readonly network?: NetworkData
}

interface LastValues {
  readonly when?: readonly AvailableDateTimeOption[]
  readonly where?: MeetingLocationChatMessage
  readonly amount?: AmountChatMessage
}

interface FoldState {
  readonly plan: TradePlan
  readonly last: Readonly<Record<Side, LastValues>>
}

type PlanEvents = ReadonlyMap<ChatMessageId | ChatTransientMessageId, PlanEvent>

const EMPTY_PLAN: TradePlan = {when: {}, where: {}, amount: {}}
const INITIAL_STATE: FoldState = {
  plan: EMPTY_PLAN,
  last: {me: {}, them: {}},
}

/** The sender calls a price of their own 'your', the receiver calls it 'custom'. */
export function isSameAmount(a: AmountData, b: AmountData): boolean {
  const comparable = (amount: AmountData): AmountData => ({
    btcAmount: amount.btcAmount,
    btcPrice: amount.btcPrice,
    currency: amount.currency,
    feeAmount: amount.feeAmount ?? 0,
    fiatAmount: amount.fiatAmount,
    tradePriceType:
      amount.tradePriceType === 'your' ? 'custom' : amount.tradePriceType,
  })
  return deepEqual(comparable(a), comparable(b))
}

export function isSamePlace(
  a: MeetingLocationChatMessage['data'],
  b: MeetingLocationChatMessage['data']
): boolean {
  return (
    a.latitude === b.latitude &&
    a.longitude === b.longitude &&
    !a.area === !b.area &&
    (a.note ?? '') === (b.note ?? '')
  )
}

/** An area around the agreed place says nothing new either. */
export function isPlaceKept(
  agreed: MeetingLocationChatMessage['data'],
  value: MeetingLocationChatMessage['data']
): boolean {
  return (
    isSamePlace(agreed, value) ||
    (!agreed.area &&
      !!value.area &&
      isLocationAccepted({data: value}, {data: agreed, pickedFromArea: true}))
  )
}

function whenAfter(
  term: WhenTerm,
  by: Side,
  {
    picks,
    suggestions,
  }: {
    readonly picks?: DateTimeChatMessage['picks']
    readonly suggestions: readonly AvailableDateTimeOption[]
  },
  offered: readonly AvailableDateTimeOption[] | undefined
): WhenTerm {
  if (picks)
    return isInside(picks.dateTime, offered ?? [])
      ? {agreed: picks.dateTime}
      : term
  if (suggestions.length === 0) return term
  if (term.agreed !== undefined && exactTimeOf(suggestions) === term.agreed)
    return {agreed: term.agreed}
  return {...term, open: {by, value: suggestions}}
}

function whereAfter(
  term: WhereTerm,
  by: Side,
  value: MeetingLocationChatMessage,
  offered: MeetingLocationChatMessage | undefined
): WhereTerm {
  if (term.agreed && isPlaceKept(term.agreed.data, value.data))
    return {agreed: term.agreed}
  // A note can be added to an agreed place without agreeing again
  if (
    term.agreed &&
    isSamePlace(term.agreed.data, {...value.data, note: term.agreed.data.note})
  )
    return {agreed: value}
  // An area is answered only while it is the open question
  const isAnswering = !!term.open && term.open.by !== by
  if (
    offered &&
    (isAnswering || !offered.data.area) &&
    isLocationAccepted(offered, value)
  )
    return {
      agreed: offered.data.area
        ? value
        : {
            ...offered,
            data: {
              ...offered.data,
              note: value.data.note ?? offered.data.note,
            },
          },
    }
  return {...term, open: {by, value}}
}

function amountAfter(
  term: AmountTerm,
  by: Side,
  value: AmountChatMessage,
  offered: AmountChatMessage | undefined
): AmountTerm {
  if (term.agreed && isSameAmount(term.agreed, value))
    return {agreed: term.agreed}
  if (offered && isSameAmount(offered, value)) return {agreed: offered}
  return {...term, open: {by, value}}
}

type Change = 'suggested' | 'agreed' | 'kept'

function changeOf<A, S>(
  before: Term<A, S>,
  after: Term<A, S>
): Change | undefined {
  if (before === after) return undefined
  if (after.open) return 'suggested'
  if (!deepEqual(before.agreed, after.agreed)) return 'agreed'
  return before.open ? 'kept' : undefined
}

function applyUpdate(
  {plan, last}: FoldState,
  by: Side,
  update: TradeChecklistUpdate
): FoldState & {readonly event: PlanEvent} {
  const offered = last[by === 'me' ? 'them' : 'me']
  const dateAndTime = update.dateAndTime && {
    ...update.dateAndTime,
    suggestions: possibleOptions(update.dateAndTime.suggestions ?? []),
  }
  const next: TradePlan = {
    when: dateAndTime
      ? whenAfter(plan.when, by, dateAndTime, offered.when)
      : plan.when,
    where: update.location
      ? whereAfter(plan.where, by, update.location, offered.where)
      : plan.where,
    amount: update.amount
      ? amountAfter(plan.amount, by, update.amount, offered.amount)
      : plan.amount,
    network: update.network ?? plan.network,
  }
  const valuesOf = (change: Change): PlanValues => ({
    ...(changeOf(plan.when, next.when) === change
      ? {
          when:
            next.when.open?.value ??
            (next.when.agreed === undefined
              ? undefined
              : [exactOption(next.when.agreed)]),
        }
      : {}),
    ...(changeOf(plan.where, next.where) === change
      ? {where: (next.where.open?.value ?? next.where.agreed)?.data}
      : {}),
    ...(changeOf(plan.amount, next.amount) === change
      ? {amount: next.amount.open?.value ?? next.amount.agreed}
      : {}),
  })

  return {
    plan: next,
    last: {
      ...last,
      [by]: {
        when: dateAndTime ? dateAndTime.suggestions : last[by].when,
        where: update.location ?? last[by].where,
        amount: update.amount ?? last[by].amount,
      },
    },
    event: {
      suggested: valuesOf('suggested'),
      agreed: valuesOf('agreed'),
      kept: valuesOf('kept'),
      network: update.network,
    },
  }
}

/** A meeting that is over is nothing to keep once a new time is suggested. */
export function withoutPastMeeting(plan: TradePlan, now: number): TradePlan {
  const {agreed, open} = plan.when
  return open && agreed !== undefined && agreed <= now
    ? {...plan, when: {open}}
    : plan
}

/** Reads the plan from the messages, so both phones come to the same result. */
export function foldTradePlan(messages: readonly ChatMessageWithState[]): {
  readonly plan: TradePlan
  readonly events: PlanEvents
  /** What they said last. Repeating it agrees, even after I turned it down. */
  readonly theirLast: PlanValues
  /** What I said last. A new suggestion of theirs replaces it. */
  readonly myLast: PlanValues
} {
  const events = new Map<ChatMessageId | ChatTransientMessageId, PlanEvent>()

  const {plan, last} = Array.reduce(
    messages,
    INITIAL_STATE,
    (state, {message, state: messageState}) => {
      if (messageState !== 'sent' && messageState !== 'received') return state
      // A chat that was opened again starts with an empty checklist
      if (message.messageType === 'APPROVE_MESSAGING') return INITIAL_STATE
      if (
        message.messageType !== 'TRADE_CHECKLIST_UPDATE' ||
        !message.tradeChecklistUpdate
      )
        return state

      const {event, ...next} = applyUpdate(
        state,
        messageState === 'sent' ? 'me' : 'them',
        message.tradeChecklistUpdate
      )
      events.set(message.uuid, event)
      return next
    }
  )
  const valuesOf = ({when, where, amount}: LastValues): PlanValues => ({
    when,
    where: where?.data,
    amount,
  })
  return {
    plan,
    events,
    theirLast: valuesOf(last.them),
    myLast: valuesOf(last.me),
  }
}
