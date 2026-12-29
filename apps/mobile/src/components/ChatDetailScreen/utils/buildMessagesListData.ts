import {type ChatMessageId} from '@vexl-next/domain/src/general/messaging'
import {Array, HashSet, Option, pipe} from 'effect'
import {type DateTime} from 'luxon'
import {
  type ChatMessageWithState,
  type ChatWithMessages,
} from '../../../state/chat/domain'
import {type TradeChecklistInState} from '../../../state/tradeChecklist/domain'
import {isRevealMessageWithoutCard} from '../../../state/tradeChecklist/utils/exchangeDetails'
import {friendCheckPromptAnchor} from '../../../state/tradeChecklist/utils/friendCheck'
import unixMillisecondsToLocaleDateTime from '../../../utils/unixMillisecondsToLocaleDateTime'
import {type TradingChecklistSuggestion} from '../components/VexlbotMessageItem/domain'
import {
  getMessageTime,
  getUniqueKey,
  type MessageWithState,
} from './VexlBotMessageOrMessageWithState'

export type MessagesListItem =
  | {
      type: 'time'
      time: DateTime
      key: string
    }
  | {
      type: 'message'
      message: ChatMessageWithState
      isLatest: boolean
      key: string
    }
  | {
      type: 'tradePlan'
      messages: readonly ChatMessageWithState[]
      /** What they typed together with it, it comes right after. */
      words?: string
      key: string
    }
  | {
      type: 'space'
      key: string
    }
  | {
      type: 'originInfo'
      key: string
    }
  | {
      type: 'vexlBot'
      key: string
      data: TradingChecklistSuggestion
    }
  | {
      type: 'typingIndicator'
      key: string
    }
  | {
      type: 'restoredDivider'
      key: string
    }
  | {
      type: 'friendCheckPrompt'
      key: string
    }
  | {
      type: 'donationPrompt'
      key: string
    }

const FRIEND_CHECK_PROMPT: MessagesListItem = {
  type: 'friendCheckPrompt',
  key: 'friendCheckPrompt',
}

const DONATION_PROMPT: MessagesListItem = {
  type: 'donationPrompt',
  key: 'donationPrompt',
}

function isRestored(message: ChatMessageWithState): boolean {
  return (
    (message.state === 'received' || message.state === 'sent') &&
    !!message.restored
  )
}

function messagesToListData(
  messages: MessageWithState[],
  lastRestoredMessageKey: string | undefined
): MessagesListItem[] {
  const result = [] as MessagesListItem[]

  let prevMessageMillis: number | null = null

  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (!message) continue
    const messageMillis = getMessageTime(message)
    const timeItem: () => MessagesListItem = () => ({
      type: 'time',
      time: unixMillisecondsToLocaleDateTime(messageMillis),
      key: `time-${getUniqueKey(message)}`,
    })

    if (i === messages.length - 1) result.push(timeItem())

    const minutesDiff =
      prevMessageMillis === null
        ? 0
        : (messageMillis - prevMessageMillis) / 60_000

    if (minutesDiff > 10) {
      result.push(timeItem())
    } else if (minutesDiff > 1) {
      result.push({
        type: 'space',
        key: `space-${getUniqueKey(message)}`,
      })
    }
    prevMessageMillis = messageMillis

    result.push({
      type: 'message',
      message: message.message,
      isLatest: i === 0,
      key: `message-${getUniqueKey(message)}`,
    })

    if (getUniqueKey(message) === lastRestoredMessageKey) {
      result.push({type: 'restoredDivider', key: 'restoredDivider'})
    }
  }

  return [...result, {type: 'typingIndicator', key: 'typingIndicator'}]
}

const filterHiddenMessagesIds =
  (hiddenMessagesIds: ChatWithMessages['hiddenMessagesIds']) =>
  (message: ChatMessageWithState) => {
    return !HashSet.has(hiddenMessagesIds, message.message.uuid)
  }

export default function buildMessagesListData(
  messages: ChatMessageWithState[],
  hiddenMessagesIds: ChatWithMessages['hiddenMessagesIds'],
  tradeChecklist: TradeChecklistInState,
  donationPromptAfterMessageId?: ChatMessageId,
  showsTradePlan = false
): MessagesListItem[] {
  const visibleMessages = pipe(
    messages,
    Array.filter(filterHiddenMessagesIds(hiddenMessagesIds)),
    Array.filter(
      (message) =>
        !isRevealMessageWithoutCard({messages, tradeChecklist}, message)
    ),
    Array.map(
      (message): MessageWithState => ({
        type: 'message',
        message,
      })
    )
  )
  const lastRestoredMessageKey = pipe(
    visibleMessages,
    Array.findLast((one) => isRestored(one.message)),
    Option.map(getUniqueKey),
    Option.getOrUndefined
  )

  return pipe(
    messagesToListData(Array.reverse(visibleMessages), lastRestoredMessageKey),
    insertAfterMessage(
      pipe(
        friendCheckPromptAnchor(messages),
        Option.map((anchor) => anchor.message.uuid)
      ),
      FRIEND_CHECK_PROMPT
    ),
    insertAfterMessage(
      Option.fromNullable(donationPromptAfterMessageId),
      DONATION_PROMPT
    ),
    (items) => (showsTradePlan ? groupTradePlanUpdates(items) : items)
  )
}

function isTradePlanUpdate({message, state}: ChatMessageWithState): boolean {
  if (state !== 'sent' && state !== 'received') return false
  const update =
    message.messageType === 'TRADE_CHECKLIST_UPDATE'
      ? message.tradeChecklistUpdate
      : undefined
  return (
    !!update?.dateAndTime ||
    !!update?.location ||
    !!update?.amount ||
    !!update?.network
  )
}

function wereSentTogether(
  a: ChatMessageWithState,
  b: ChatMessageWithState,
  maxGap = 1000
): boolean {
  return (
    a.state === b.state && Math.abs(a.message.time - b.message.time) < maxGap
  )
}

// The words wait until the plan is delivered
const MAX_GAP_BEFORE_WORDS = 5000

/** A plan is sent as one message per item, in the chat it reads as one. */
function groupTradePlanUpdates(items: MessagesListItem[]): MessagesListItem[] {
  const result: MessagesListItem[] = []
  for (const item of items) {
    const previous = result.at(-1)
    if (item.type !== 'message' || !isTradePlanUpdate(item.message)) {
      if (
        item.type === 'message' &&
        item.message.message.messageType === 'MESSAGE' &&
        previous?.type === 'tradePlan' &&
        previous.messages[0] &&
        wereSentTogether(
          previous.messages[0],
          item.message,
          MAX_GAP_BEFORE_WORDS
        )
      )
        result[result.length - 1] = {
          ...previous,
          words: item.message.message.text,
        }
      result.push(item)
    } else if (
      previous?.type === 'tradePlan' &&
      previous.messages[0] &&
      wereSentTogether(previous.messages[0], item.message)
    )
      result[result.length - 1] = {
        ...previous,
        messages: [...previous.messages, item.message],
      }
    else
      result.push({
        type: 'tradePlan',
        key: item.key,
        messages: [item.message],
      })
  }
  return result
}

const insertAfterMessage =
  (messageId: Option.Option<ChatMessageId>, itemToInsert: MessagesListItem) =>
  (items: MessagesListItem[]): MessagesListItem[] =>
    pipe(
      messageId,
      Option.flatMap((id) =>
        Array.findFirstIndex(items, (item) => item.key === `message-${id}`)
      ),
      Option.flatMap((index) => Array.insertAt(items, index + 1, itemToInsert)),
      Option.getOrElse(() => items)
    )
