import {
  type ChatMessageId,
  type ReactionEmoji,
} from '@vexl-next/domain/src/general/messaging'
import {Array, Option, Order, pipe, Record} from 'effect'
import {
  type ChatMessageWithState,
  type ChatReactions,
  type MessageReactions,
} from '../domain'

function setMessageReactions(
  reactions: ChatReactions,
  targetMessageId: ChatMessageId,
  updated: MessageReactions
): ChatReactions {
  return updated.mine === undefined &&
    updated.theirs === undefined &&
    updated.theirsUpdatedAt === undefined
    ? Record.remove(reactions, targetMessageId)
    : {...reactions, [targetMessageId]: updated}
}

export function setMyReaction({
  reactions,
  targetMessageId,
  emoji,
}: {
  reactions: ChatReactions
  targetMessageId: ChatMessageId
  emoji: ReactionEmoji | undefined
}): ChatReactions {
  return setMessageReactions(reactions, targetMessageId, {
    ...reactions[targetMessageId],
    mine: emoji,
  })
}

export function applyReceivedReactions(
  reactions: ChatReactions,
  messages: readonly ChatMessageWithState[]
): ChatReactions {
  return pipe(
    messages,
    Array.filterMap(({state, message}) =>
      state === 'received' && message.messageType === 'REACTION'
        ? Option.some(message)
        : Option.none()
    ),
    Array.sortWith((message) => message.time, Order.number),
    Array.reduce(reactions, (acc, {time, reaction}) => {
      const {targetMessageId, emoji} = reaction
      const current = acc[targetMessageId]
      if (
        current?.theirsUpdatedAt !== undefined &&
        time <= current.theirsUpdatedAt
      )
        return acc

      return setMessageReactions(acc, targetMessageId, {
        ...current,
        theirs: emoji,
        theirsUpdatedAt: time,
      })
    })
  )
}
