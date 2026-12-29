import {
  generateChatMessageId,
  type ChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {
  type RevealStatus,
  type TradeChecklistUpdate,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {
  unixMillisecondsNow,
  type UnixMilliseconds,
} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import sendMessage, {
  type SendMessageApiErrors,
} from '@vexl-next/resources-utils/src/chat/sendMessage'
import {type ErrorEncryptingMessage} from '@vexl-next/resources-utils/src/chat/utils/chatCrypto'
import {type JsonStringifyError} from '@vexl-next/resources-utils/src/utils/parsing'
import {
  Array,
  Effect,
  pipe,
  Schema,
  Struct,
  type ParseResult,
} from 'effect/index'
import {flow} from 'fp-ts/function'
import {atom} from 'jotai'
import {apiAtom} from '../../../api'
import {type ActionAtomType} from '../../../utils/atomUtils/ActionAtomType'
import {type FocusAtomType} from '../../../utils/atomUtils/FocusAtomType'
import {version} from '../../../utils/environment'
import removeFile from '../../../utils/removeFile'
import {tradeChecklistDataAtom} from '../../tradeChecklist/atoms/fromChatAtoms'
import {updateTradeChecklistState} from '../../tradeChecklist/utils'
import {type ChatMessageWithState, type ChatWithMessages} from '../domain'
import {addMessagesToChat} from '../utils/addMessageToChat'
import addRealLifeInfoToChat from '../utils/addRealLifeInfoToChat'
import {myChatRecoveryProofToShare} from '../utils/myChatRecoveryProof'
import {replaceIdentityImageFileUriWithBase64} from '../utils/replaceIdentityImageFileUriWithBase64'
import {scheduleTradeReminderIfNeeded} from '../utils/scheduleTradeReminderIfNeeded'

const MINIMAL_REQUIRED_VERSION = Schema.decodeSync(VersionString)('1.25.0')

// A decline must never carry the sender's name, photo or phone number.
function withoutDataWhenDeclined<
  T extends {status?: RevealStatus; timestamp: UnixMilliseconds},
>(reveal: T | undefined): T | Pick<T, 'status' | 'timestamp'> | undefined {
  if (reveal?.status !== 'DISAPPROVE_REVEAL') return reveal
  return {status: reveal.status, timestamp: reveal.timestamp}
}

export default function createSubmitChecklistUpdateActionAtom(
  chatWithMessagesAtom: FocusAtomType<ChatWithMessages>
): ActionAtomType<
  [TradeChecklistUpdate],
  Effect.Effect<
    ChatMessageWithState[],
    | SendMessageApiErrors
    | ErrorEncryptingMessage
    | JsonStringifyError
    | ParseResult.ParseError
  >
> {
  return atom(null, (get, set, update: TradeChecklistUpdate) => {
    const api = get(apiAtom)
    const chatWithMessages = get(chatWithMessagesAtom)
    const tradeChecklistData = get(tradeChecklistDataAtom)

    return Effect.gen(function* () {
      const updateKeys = Struct.keys(update)

      const identityRevealChatMessageOrUndefined =
        yield* replaceIdentityImageFileUriWithBase64(
          withoutDataWhenDeclined(update.identity)
        )

      const toSend = Array.map(updateKeys, (key) => ({
        key,
        message: {
          text: 'Checklist updated',
          messageType: 'TRADE_CHECKLIST_UPDATE',
          tradeChecklistUpdate:
            key === 'identity'
              ? {
                  identity: identityRevealChatMessageOrUndefined,
                }
              : key === 'contact'
                ? {contact: withoutDataWhenDeclined(update.contact)}
                : {[key]: update[key]},
          time: unixMillisecondsNow(),
          uuid: generateChatMessageId(),
          myVersion: version,
          senderPublicKey: chatWithMessages.chat.otherSide.publicKey,
          minimalRequiredVersion: MINIMAL_REQUIRED_VERSION,
        } satisfies ChatMessage,
      }))

      const [failures, sentMessages] = yield* pipe(
        Array.map(toSend, ({key, message}) =>
          pipe(
            Effect.Do,
            Effect.flatMap(() =>
              sendMessage({
                api: api.chat,
                senderKeypair: chatWithMessages.chat.inbox.privateKey,
                receiverPublicKey: chatWithMessages.chat.otherSide.publicKey,
                message,
                notificationApi: api.notification,
                theirNotificationToken:
                  chatWithMessages.chat.otherSideVexlToken,
                recoveryProof: myChatRecoveryProofToShare(
                  get,
                  chatWithMessages
                ),
              })
            ),
            Effect.map((serverMessage) => ({key, message, serverMessage})),
            Effect.either
          )
        ),
        Effect.allWith({concurrency: 'unbounded'}),
        Effect.map(Array.separate)
      )
      // What was delivered counts for the other side even when the rest failed
      const delivered = Struct.pick(
        update,
        ...Array.map(sentMessages, ({key}) => key)
      )

      const successMessages: ChatMessageWithState[] = Array.map(
        sentMessages,
        ({message, serverMessage}) => ({
          message: {
            ...message,
            tradeChecklistUpdate: message.tradeChecklistUpdate,
          },
          state: 'sent',
          receivedByServerAt: serverMessage.receivedByServerAt,
        })
      )

      if (
        delivered.identity?.status === 'DISAPPROVE_REVEAL' &&
        tradeChecklistData.identity.received?.image
      ) {
        void removeFile(tradeChecklistData.identity.received.image)()
      }

      set(
        chatWithMessagesAtom,
        flow(
          (old) =>
            ({
              ...old,
              tradeChecklist: updateTradeChecklistState(old.tradeChecklist)({
                update: delivered,
                direction: 'sent',
              }),
            }) satisfies ChatWithMessages,
          (chat) =>
            addRealLifeInfoToChat(chat, {
              update: delivered,
              requested: chatWithMessages.tradeChecklist,
            }),
          addMessagesToChat(successMessages),
          scheduleTradeReminderIfNeeded([delivered])
        )
      )

      if (Array.isNonEmptyArray(failures))
        return yield* Effect.fail(Array.headNonEmpty(failures))

      return successMessages
    })
  })
}
