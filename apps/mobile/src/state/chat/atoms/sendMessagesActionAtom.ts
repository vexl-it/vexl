import {
  generateChatMessageId,
  type ChatId,
  type TextChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {
  now,
  UnixMilliseconds,
} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import sendMessage from '@vexl-next/resources-utils/src/chat/sendMessage'
import {Array, Duration, Effect, Option, pipe, Schema} from 'effect'
import {atom} from 'jotai'
import {apiAtom} from '../../../api'
import {
  claimDonationPromptDisplayActionAtom,
  DONATION_PROMPT_CHAT_MESSAGES_THRESHOLD_COUNT,
} from '../../../components/DonationPrompt/atoms/stateAtoms'
import {reportRequestChatUpdatedActionAtom} from '../../../utils/analytics'
import {type ActionAtomType} from '../../../utils/atomUtils/ActionAtomType'
import {type FocusAtomType} from '../../../utils/atomUtils/FocusAtomType'
import {version} from '../../../utils/environment'
import runWhenIdleWithTimeout from '../../../utils/runWhenIdleWithTimeout'
import {uploadChatImageIfAnyActionAtom} from '../chatImages'
import {type ChatMessageWithState, type ChatWithMessages} from '../domain'
import addMessageToChat from '../utils/addMessageToChat'

type SendMessagesAtom = ActionAtomType<
  [Array.NonEmptyReadonlyArray<TextChatMessage>],
  void
>

type SendingError = Extract<
  ChatMessageWithState,
  {state: 'sendingError'}
>['error']

const SEND_TIMEOUT = Duration.minutes(2)

// Later sends and retries in a chat wait for its earlier batches, also when
// the chat screen is opened again in the meantime.
const sendQueues = new Map<ChatId, Effect.Semaphore>()

function getSendQueue(chatId: ChatId): Effect.Semaphore {
  const existing = sendQueues.get(chatId)
  if (existing) return existing
  const queue = Effect.unsafeMakeSemaphore(1)
  sendQueues.set(chatId, queue)
  return queue
}

/**
 * Shows all messages as sending right away, then sends them one by one so
 * they reach the other side in the given order. The first failure stops the
 * rest of the batch.
 */
export default function sendMessagesActionAtom(
  chatWithMessagesAtom: FocusAtomType<ChatWithMessages>
): SendMessagesAtom {
  return atom(null, (get, set, messages) => {
    const api = get(apiAtom)

    const showAsSending = (message: TextChatMessage): void => {
      set(chatWithMessagesAtom, addMessageToChat({state: 'sending', message}))
    }

    // Each message goes after the latest one in the chat, even when the
    // client clock is behind the server time other messages are ordered by.
    const [, queuedMessages] = Array.mapAccum(
      messages,
      pipe(
        Array.last(get(chatWithMessagesAtom).messages),
        Option.map((last) => last.receivedByServerAt ?? last.message.time),
        Option.getOrElse(() => 0)
      ),
      (previousTime, message) => {
        const time = Math.max(message.time, previousTime + 1)
        return [
          time,
          {...message, time: Schema.decodeSync(UnixMilliseconds)(time)},
        ]
      }
    )
    Array.forEach(queuedMessages, showAsSending)

    const chatWithMessages = get(chatWithMessagesAtom)
    const {chat} = chatWithMessages
    const numberOfMessagesInChat = Array.countBy(
      chatWithMessages.messages,
      (one) => one.message.messageType === 'MESSAGE'
    )

    const sendingMessages = (): readonly TextChatMessage[] =>
      Array.filterMap(get(chatWithMessagesAtom).messages, (one) =>
        one.state === 'sending' && one.message.messageType === 'MESSAGE'
          ? Option.some(one.message)
          : Option.none()
      )

    // Current versions of the batch messages that still wait to be sent.
    // Empty once the chat is deleted, so the rest of its batch is not sent.
    const stillSending = (
      batch: readonly TextChatMessage[]
    ): readonly TextChatMessage[] =>
      Array.filter(sendingMessages(), (message) =>
        Array.some(batch, (one) => one.uuid === message.uuid)
      )

    // Sent messages are ordered by server time, which is later than the
    // client time of the messages queued after it, so move those after it.
    const moveQueuedAfter = (
      sent: TextChatMessage,
      receivedByServerAt: UnixMilliseconds
    ): void => {
      pipe(
        sendingMessages(),
        Array.filter((message) => message.time > sent.time),
        Array.forEach((message, index) => {
          showAsSending({
            ...message,
            time: Schema.decodeSync(UnixMilliseconds)(
              receivedByServerAt + index + 1
            ),
          })
        })
      )
    }

    const markAsFailed = (
      batch: readonly TextChatMessage[],
      error: SendingError
    ): void => {
      Array.forEach(stillSending(batch), (message) => {
        set(
          chatWithMessagesAtom,
          addMessageToChat({state: 'sendingError', error, message})
        )
      })
    }

    const sendMessageInChat = (
      message: TextChatMessage
    ): Effect.Effect<Option.Option<ChatMessageWithState>> =>
      set(uploadChatImageIfAnyActionAtom, {message, chat}).pipe(
        // A hanging request would otherwise hold back every later send.
        Effect.timeout(SEND_TIMEOUT),
        Effect.flatMap((preparedMessage) =>
          // The chat may have been deleted while the image was uploading.
          !Array.isNonEmptyReadonlyArray(stillSending([message]))
            ? Effect.succeedNone
            : sendMessage({
                message: preparedMessage,
                api: api.chat,
                senderKeypair: chat.inbox.privateKey,
                receiverPublicKey: chat.otherSide.publicKey,
                notificationApi: api.notification,
                theirNotificationToken: chat.otherSideVexlToken,
              }).pipe(
                Effect.timeout(SEND_TIMEOUT),
                Effect.map(
                  (serverMessage): ChatMessageWithState => ({
                    state: 'sent',
                    message: preparedMessage,
                    receivedByServerAt: serverMessage.receivedByServerAt,
                  })
                ),
                Effect.catchTag('ReceiverInboxDoesNotExistError', () =>
                  Effect.succeed<ChatMessageWithState>({
                    state: 'received',
                    message: {
                      messageType: 'INBOX_DELETED',
                      time: now(),
                      senderPublicKey: chat.otherSide.publicKey,
                      uuid: generateChatMessageId(),
                      myVersion: version,
                      text: 'Inbox deleted',
                    },
                  })
                ),
                Effect.catchAll((error) =>
                  Effect.succeed<ChatMessageWithState>({
                    state: 'sendingError',
                    error,
                    message: preparedMessage,
                  })
                ),
                Effect.asSome
              )
        ),
        Effect.catchAll((error) =>
          Array.isNonEmptyReadonlyArray(stillSending([message]))
            ? Effect.succeedSome<ChatMessageWithState>({
                state: 'sendingError',
                error,
                message,
              })
            : Effect.succeedNone
        )
      )

    const sendInOrder = (
      batch: readonly TextChatMessage[]
    ): Effect.Effect<void> =>
      Effect.gen(function* () {
        const pending = stillSending(batch)
        if (!Array.isNonEmptyReadonlyArray(pending)) return

        const [message, ...rest] = pending
        const sendResult = yield* sendMessageInChat(message)
        if (Option.isNone(sendResult)) return

        const result = sendResult.value
        set(chatWithMessagesAtom, addMessageToChat(result))

        if (result.state === 'sendingError') {
          markAsFailed(rest, result.error)
          return
        }
        if (result.state !== 'sent') {
          markAsFailed(pending, {_tag: 'ReceiverInboxDoesNotExistError'})
          return
        }
        set(reportRequestChatUpdatedActionAtom, {
          chat: get(chatWithMessagesAtom),
          newMessages: [],
        })

        if (
          numberOfMessagesInChat >
            DONATION_PROMPT_CHAT_MESSAGES_THRESHOLD_COUNT &&
          set(claimDonationPromptDisplayActionAtom, {skipCooldown: false})
        )
          set(chatWithMessagesAtom, (chat) => ({
            ...chat,
            donationPromptAfterMessageId: message.uuid,
          }))

        if (result.receivedByServerAt)
          moveQueuedAfter(message, result.receivedByServerAt)
        yield* sendInOrder(rest)
      })

    // Timeout prevents message sending from starving during continuous interactions.
    runWhenIdleWithTimeout(
      () => {
        Effect.runFork(
          getSendQueue(chat.id).withPermits(1)(sendInOrder(queuedMessages))
        )
      },
      {timeout: 500}
    )
  })
}
