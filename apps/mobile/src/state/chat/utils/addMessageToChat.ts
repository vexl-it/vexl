import {Array} from 'effect'
import {flow} from 'fp-ts/lib/function'
import addToSortedArray from '../../../utils/addToSortedArray'
import {type ChatMessageWithState, type ChatWithMessages} from '../domain'
import areMessagesEqual from './areMessagesEqual'
import compareMessages from './compareMessages'
import isMetadataOnlyMessage from './isMetadataOnlyMessage'

function updateChatVersion(
  message: ChatMessageWithState
): (chat: ChatWithMessages) => ChatWithMessages {
  return (chat) => {
    if (!message.message.myVersion) return chat

    switch (message.state) {
      case 'received':
      case 'receivedButRequiresNewerVersion':
        return {
          ...chat,
          chat: {
            ...chat.chat,
            otherSideVersion:
              message.message?.myVersion ?? chat.chat.otherSideVersion,
          },
        }
      case 'sending':
      case 'sendingError':
      case 'sent':
        return {
          ...chat,
          chat: {
            ...chat.chat,
            lastReportedVersion:
              message.message?.myVersion ?? chat.chat.lastReportedVersion,
          },
        }
    }
  }
}

function updateVexlToken(
  message: ChatMessageWithState
): (chat: ChatWithMessages) => ChatWithMessages {
  return (chat) => {
    if (message.state === 'received') {
      return {
        ...chat,
        chat: {
          ...chat.chat,
          otherSideVexlToken: message.message.myVexlToken,
        },
      }
    }
    return chat
  }
}

function markLastMessageAsNotReadByOtherSide(
  message: ChatMessageWithState
): (chat: ChatWithMessages) => ChatWithMessages {
  return (chat) => {
    if (message.state === 'sent' && !isMetadataOnlyMessage(message)) {
      return {
        ...chat,
        chat: {
          ...chat.chat,
          lastMessageReadByOtherSideAt: undefined,
        },
      }
    }
    return chat
  }
}

export default function addMessageToChat(
  message: ChatMessageWithState
): (chat: ChatWithMessages) => ChatWithMessages {
  return flow(
    (chat) =>
      isMetadataOnlyMessage(message)
        ? chat
        : ({
            ...chat,
            messages: addMessageToMessagesArray(chat.messages)(message),
          } satisfies ChatWithMessages),
    markLastMessageAsNotReadByOtherSide(message),
    updateChatVersion(message),
    updateVexlToken(message)
  )
}

export function addMessagesToChat(
  messages: ChatMessageWithState[]
): (chat: ChatWithMessages) => ChatWithMessages {
  return flow(
    (chat) =>
      ({
        ...chat,
        messages: Array.reduce(messages, chat.messages, (all, message) =>
          addMessageToMessagesArray(all)(message)
        ),
      }) satisfies ChatWithMessages,
    (chat) => (messages[0] ? updateChatVersion(messages[0])(chat) : chat),
    (chat) => (messages[0] ? updateVexlToken(messages[0])(chat) : chat)
  )
}

function addMessageToMessagesArray(
  messages: ChatMessageWithState[]
): (args: ChatMessageWithState) => ChatMessageWithState[] {
  return (message) =>
    addToSortedArray(messages, compareMessages, areMessagesEqual)(message)
}
