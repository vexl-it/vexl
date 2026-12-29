import {Array, Option} from 'effect'
import * as A from 'fp-ts/Array'
import {pipe} from 'fp-ts/function'
import addToSortedArray from '../../../utils/addToSortedArray'
import {
  createEmptyTradeChecklistInState,
  type TradeChecklistInState,
} from '../../tradeChecklist/domain'
import {updateTradeChecklistState} from '../../tradeChecklist/utils'
import {type ChatMessageWithState, type ChatWithMessages} from '../domain'
import addRealLifeInfoToChat from './addRealLifeInfoToChat'
import areMessagesEqual from './areMessagesEqual'
import {
  consumesHistory,
  latestRecoveryProof,
  restoredMessagesFromHistory,
} from './chatRecovery'
import compareMessages from './compareMessages'
import isMetadataOnlyMessage, {
  isHiddenMetadataMessage,
} from './isMetadataOnlyMessage'
import processContactRevealMessageIfAny from './processContactRevealMessageIfAny'
import processIdentityRevealMessageIfAny from './processIdentityRevealMessageIfAny'
import {applyReceivedReactions} from './reactions'
import {scheduleTradeReminderIfNeeded} from './scheduleTradeReminderIfNeeded'

function tradeChecklistFromMessages(
  messages: readonly ChatMessageWithState[]
): TradeChecklistInState {
  return Array.reduce(
    messages,
    createEmptyTradeChecklistInState(),
    (state, one) =>
      one.message.messageType === 'TRADE_CHECKLIST_UPDATE' &&
      (one.state === 'received' || one.state === 'sent')
        ? updateTradeChecklistState(state)({
            update: one.message.tradeChecklistUpdate,
            direction: one.state,
          })
        : state
  )
}

export default function addMessagesToChats(
  chats: ChatWithMessages[]
): (toAdd: ChatMessageWithState[]) => ChatWithMessages[] {
  return (toAdd) =>
    pipe(
      chats,
      A.map((oneChat) => {
        const messagesToAddToThisChat = toAdd.filter(
          (oneMessage) =>
            oneMessage.message.senderPublicKey ===
            oneChat.chat.otherSide.publicKey
        )

        if (messagesToAddToThisChat.length === 0) return oneChat

        const restoredMessages = restoredMessagesFromHistory({
          chat: oneChat,
          incoming: messagesToAddToThisChat,
        })
        const isHistoryMerged = Array.isNonEmptyArray(restoredMessages)
        const historyMerged =
          oneChat.historyMerged ||
          consumesHistory({chat: oneChat, incoming: messagesToAddToThisChat})
        const incomingMessages = Array.sort(
          [...messagesToAddToThisChat, ...restoredMessages],
          compareMessages
        )
        const receivedMessages = Array.filter(
          incomingMessages,
          (one) => one.state === 'received'
        )

        const messages = Array.reduce(
          incomingMessages,
          oneChat.messages,
          (originalList, newMessage) =>
            addToSortedArray(
              originalList,
              compareMessages,
              areMessagesEqual
            )(newMessage)
        )

        const identityRevealMessage = receivedMessages
          .filter((one) => ['APPROVE_REVEAL'].includes(one.message.messageType))
          ?.at(-1)

        const contactRevealMessage = receivedMessages
          .filter((one) =>
            ['APPROVE_CONTACT_REVEAL'].includes(one.message.messageType)
          )
          ?.at(-1)

        const tradeChecklistUpdates = Array.filterMap(
          messagesToAddToThisChat,
          ({message}) =>
            message.messageType === 'TRADE_CHECKLIST_UPDATE'
              ? Option.some(message.tradeChecklistUpdate)
              : Option.none()
        )

        const lastReceivedMessage = messages.findLast(
          (one) =>
            one.state === 'received' ||
            one.state === 'receivedButRequiresNewerVersion'
        )

        const isOnlyMetadataUpdate = messagesToAddToThisChat.every(
          isMetadataOnlyMessage
        )

        // A history carries a token for the chat recovered by it
        const vexlTokenUpdateFromOtherSide = Array.findLast(
          messagesToAddToThisChat,
          ({state, message}) =>
            state === 'received' &&
            (message.messageType === 'FCM_CYPHER_UPDATE' ||
              (message.messageType === 'HISTORY' && !!message.myVexlToken))
              ? Option.some(message)
              : Option.none()
        )

        return pipe(
          {
            ...oneChat,
            historyMerged,
            otherSideRecoveryProof:
              latestRecoveryProof(messagesToAddToThisChat) ??
              oneChat.otherSideRecoveryProof,
            messages: Array.filter(
              messages,
              (one) => !isHiddenMetadataMessage(one)
            ),
            reactions: applyReceivedReactions(
              oneChat.reactions,
              messagesToAddToThisChat
            ),
            // Restored history lands before updates we already applied
            tradeChecklist: isHistoryMerged
              ? tradeChecklistFromMessages(messages)
              : Array.reduce(
                  tradeChecklistUpdates,
                  oneChat.tradeChecklist,
                  (acc, update) =>
                    updateTradeChecklistState(acc)({
                      update,
                      direction: 'received',
                    })
                ),
            chat: {
              ...oneChat.chat,
              isUnread: isOnlyMetadataUpdate ? oneChat.chat.isUnread : true,
              otherSideVexlToken: Option.match(vexlTokenUpdateFromOtherSide, {
                onSome: (message) => message.myVexlToken,
                onNone: () =>
                  (lastReceivedMessage?.state === 'received'
                    ? lastReceivedMessage.message.myVexlToken
                    : undefined) ?? oneChat.chat.otherSideVexlToken,
              }),
              otherSideVersion:
                lastReceivedMessage?.message.myVersion ??
                oneChat.chat.otherSideVersion,
            },
          },
          processIdentityRevealMessageIfAny(identityRevealMessage),
          processContactRevealMessageIfAny(contactRevealMessage),
          (chat) =>
            addRealLifeInfoToChat(
              chat,
              // Covers reveals the other side requested and I approved
              isHistoryMerged
                ? {
                    update: {
                      identity: chat.tradeChecklist.identity.sent,
                      contact: chat.tradeChecklist.contact.sent,
                    },
                    requested: chat.tradeChecklist,
                  }
                : undefined
            ),
          scheduleTradeReminderIfNeeded(tradeChecklistUpdates)
        )
      })
    )
}
