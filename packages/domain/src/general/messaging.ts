import {
  PrivateKeyHolder,
  PublicKeyPemBase64,
} from '@vexl-next/cryptography/src/KeyHolder'
import {Schema} from 'effect'
import {Base64String} from '../utility/Base64String.brand'
import {UnixMilliseconds} from '../utility/UnixMilliseconds.brand'
import {UriString} from '../utility/UriString.brand'
import {generateUuid} from '../utility/Uuid.brand'
import {VersionString} from '../utility/VersionString.brand'
import {DeanonymizedUser} from './DeanonymizedUser'
import {HashedPhoneNumber} from './HashedPhoneNumber.brand'
import {RevealedRealLifeInfo} from './UserNameAndAvatar.brand'
import {ClubUuid} from './clubs'
import {LegacyRevealedUser} from './legacyIdentityReveal'
import {NoteId, OneNoteInState} from './notes'
import {
  isVexlNotificationToken,
  VexlNotificationToken,
} from './notifications/VexlNotificationToken'
import {FriendLevel, GoldenAvatarType, OfferId, OneOfferInState} from './offers'
import {TradeChecklistUpdate} from './tradeChecklist'

export const ServerVisibleMessageType = Schema.Literal(
  'MESSAGE',
  'REQUEST_REVEAL',
  'APPROVE_REVEAL',
  'DISAPPROVE_REVEAL',
  'REQUEST_MESSAGING',
  'APPROVE_MESSAGING',
  'DISAPPROVE_MESSAGING',
  'CANCEL_REQUEST_MESSAGING',
  'DELETE_CHAT',
  'BLOCK_CHAT',
  'OFFER_DELETED',
  'INBOX_DELETED',
  'APPROVE_CONTACT_REVEAL',
  'DISAPPROVE_CONTACT_REVEAL',
  'REQUEST_CONTACT_REVEAL',
  'TRADE_CHECKLIST_UPDATE',
  'VERSION_UPDATE',
  'FCM_CYPHER_UPDATE',
  'MESSAGE_READ',
  'REACTION',
  // Local-only nudge to clean up an inactive chat. MUST NEVER be sent to the
  // server or the other side.
  'INACTIVITY_REMINDER'
)
export type ServerVisibleMessageType = typeof ServerVisibleMessageType.Type

export const MessageType = Schema.Literal(
  ...ServerVisibleMessageType.literals,
  // Chat restore must stay invisible to the server, so these travel as
  // 'MESSAGE' and only the encrypted payload carries the real type.
  'REQUEST_HISTORY',
  'HISTORY'
)
export type MessageType = typeof MessageType.Type

const isServerVisibleMessageType = Schema.is(ServerVisibleMessageType)

export function toServerVisibleMessageType(
  messageType: MessageType
): ServerVisibleMessageType {
  return isServerVisibleMessageType(messageType) ? messageType : 'MESSAGE'
}

export const ChatUserIdentity = Schema.Struct({
  publicKey: PublicKeyPemBase64,
  goldenAvatarType: Schema.optional(GoldenAvatarType),
  clubsIds: Schema.optional(Schema.Array(ClubUuid)),
  realLifeInfo: Schema.optional(RevealedRealLifeInfo),
})
export type ChatUserIdentity = typeof ChatUserIdentity.Type

export const ChatMessageId = Schema.UUID.pipe(Schema.brand('ChatMessageId'))
export type ChatMessageId = typeof ChatMessageId.Type

export function generateChatMessageId(): ChatMessageId {
  return Schema.decodeSync(ChatMessageId)(generateUuid())
}

// Derived from the sender's master seed for one chat, see
// `deriveChatRecoveryProof`. Sent only into open chats, so after a backup
// restore it tells a real chat partner apart from anyone who knows the key.
export const ChatRecoveryProof = Base64String.pipe(
  Schema.brand('ChatRecoveryProof')
)
export type ChatRecoveryProof = typeof ChatRecoveryProof.Type

export const ChatImageId = Schema.UUID.pipe(Schema.brand('ChatImageId'))
export type ChatImageId = typeof ChatImageId.Type

/**
 * Pointer to an encrypted image stored on chat-service. `key` is a single-use
 * AES-256-GCM key, so only chat participants can decrypt the stored blob.
 */
export const ChatImageAttachment = Schema.Struct({
  id: ChatImageId,
  key: Base64String,
  width: Schema.Int.pipe(Schema.positive()),
  height: Schema.Int.pipe(Schema.positive()),
})
export type ChatImageAttachment = typeof ChatImageAttachment.Type

export const RepliedToData = Schema.Struct({
  text: Schema.String,
  messageAuthor: Schema.Literal('me', 'them'),
  imageAttachment: Schema.optional(ChatImageAttachment),
})
export type RepliedToData = typeof RepliedToData.Type

export const ReactionEmoji = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(32),
  Schema.brand('ReactionEmoji')
)
export type ReactionEmoji = typeof ReactionEmoji.Type

/**
 * Carries the resulting reaction state (not a toggle), so a redelivered
 * message can't undo itself. Missing `emoji` removes the reaction.
 */
export const MessageReaction = Schema.Struct({
  targetMessageId: ChatMessageId,
  emoji: Schema.optional(ReactionEmoji),
})
export type MessageReaction = typeof MessageReaction.Type

/**
 * Chat messages are discriminated by `messageType` and exist in three forms:
 * - `ChatMessage` is held in the app and stored on this device.
 * - `ChatMessagePayload` is encrypted and sent to the other side.
 * - `ChatHistoryMessage` is a message of the chat inside of a HISTORY message.
 *
 * Content of a message type shared by the forms is defined once below. Fields
 * listed only in `ChatMessage` never leave this device.
 */
const textContent = {
  imageAttachment: Schema.optional(ChatImageAttachment),
  repliedTo: Schema.optional(RepliedToData),
}

const messagingRequestContent = {
  goldenAvatarType: Schema.optional(GoldenAvatarType),
  senderClubsUuids: Schema.optional(Schema.Array(ClubUuid)),
  commonFriends: Schema.optional(Schema.Array(HashedPhoneNumber)),
  verifiedCommonFriends: Schema.optional(Schema.Array(HashedPhoneNumber)),
  friendLevel: Schema.optional(Schema.Array(FriendLevel)),
}

const contactRevealContent = {
  deanonymizedUser: Schema.optional(DeanonymizedUser),
}

const identityRevealContent = {
  deanonymizedUser: Schema.optional(DeanonymizedUser),
  image: Schema.optional(UriString),
}

const tradeChecklistContent = {
  // Older apps accepted and stored messages without the update
  tradeChecklistUpdate: Schema.optionalWith(TradeChecklistUpdate, {
    default: () => ({}),
  }),
}

const versionUpdateContent = {
  lastReceivedVersion: Schema.optional(VersionString),
}

const reactionContent = {reaction: MessageReaction}

const ContactRevealType = Schema.Literal(
  'REQUEST_CONTACT_REVEAL',
  'APPROVE_CONTACT_REVEAL'
)
const IdentityRevealType = Schema.Literal('REQUEST_REVEAL', 'APPROVE_REVEAL')

const historyMessageFields = {
  uuid: ChatMessageId,
  // Relative to the HISTORY sender
  author: Schema.Literal('me', 'them'),
  text: Schema.String,
  time: UnixMilliseconds,
}

/**
 * One message of a chat as stored by the sender of a HISTORY message. Chat
 * images travel as their original attachments, revealed identity photos as
 * base64 data uris.
 */
export const ChatHistoryMessage = Schema.Union(
  Schema.Struct({
    ...historyMessageFields,
    messageType: Schema.Literal('MESSAGE'),
    ...textContent,
    imageUnavailable: Schema.optional(Schema.Boolean),
  }),
  Schema.Struct({
    ...historyMessageFields,
    messageType: IdentityRevealType,
    ...identityRevealContent,
  }),
  Schema.Struct({
    ...historyMessageFields,
    messageType: ContactRevealType,
    ...contactRevealContent,
  }),
  Schema.Struct({
    ...historyMessageFields,
    messageType: Schema.Literal('TRADE_CHECKLIST_UPDATE'),
    ...tradeChecklistContent,
  }),
  Schema.Struct({
    ...historyMessageFields,
    messageType: Schema.Literal(
      'REQUEST_MESSAGING',
      'APPROVE_MESSAGING',
      'DISAPPROVE_MESSAGING',
      'CANCEL_REQUEST_MESSAGING',
      'DISAPPROVE_REVEAL',
      'DISAPPROVE_CONTACT_REVEAL'
    ),
  })
)
export type ChatHistoryMessage = typeof ChatHistoryMessage.Type

const historyContent = {
  history: Schema.Array(ChatHistoryMessage),
  // The receiver's proof, showing the history comes from someone the receiver
  // chatted with
  historyRecoveryProof: Schema.optional(ChatRecoveryProof),
}

const MessageTypeWithoutContent = Schema.Literal(
  'APPROVE_MESSAGING',
  'DISAPPROVE_MESSAGING',
  'CANCEL_REQUEST_MESSAGING',
  'DISAPPROVE_REVEAL',
  'DISAPPROVE_CONTACT_REVEAL',
  'DELETE_CHAT',
  'BLOCK_CHAT',
  'OFFER_DELETED',
  'INBOX_DELETED',
  'FCM_CYPHER_UPDATE',
  'MESSAGE_READ',
  'REQUEST_HISTORY'
)

const commonMessageFields = {
  uuid: ChatMessageId,
  time: UnixMilliseconds,
  myVersion: Schema.optional(VersionString),
  minimalRequiredVersion: Schema.optional(VersionString),
  // The sender's proof for this chat
  recoveryProof: Schema.optional(ChatRecoveryProof),
}

const payloadFields = {
  ...commonMessageFields,
  text: Schema.optionalWith(Schema.String, {default: () => '-'}),
  // Wire key kept from the cypher era; it carries the vexl notification token.
  myVexlToken: Schema.optional(VexlNotificationToken).pipe(
    Schema.fromKey('myFcmCypher')
  ),
}

/**
 * Other people run older and newer apps, so a change here must keep the
 * encoded form readable by them. See `chatMessageCompatibility.test.ts`.
 */
export const ChatMessagePayload = Schema.Union(
  Schema.Struct({
    ...payloadFields,
    messageType: Schema.Literal('MESSAGE'),
    ...textContent,
  }),
  Schema.Struct({
    ...payloadFields,
    messageType: Schema.Literal('REQUEST_MESSAGING'),
    ...messagingRequestContent,
  }),
  Schema.Struct({
    ...payloadFields,
    messageType: IdentityRevealType,
    deanonymizedUser: Schema.optional(LegacyRevealedUser),
  }),
  Schema.Struct({
    ...payloadFields,
    messageType: ContactRevealType,
    ...contactRevealContent,
  }),
  Schema.Struct({
    ...payloadFields,
    messageType: Schema.Literal('TRADE_CHECKLIST_UPDATE'),
    ...tradeChecklistContent,
  }),
  Schema.Struct({
    ...payloadFields,
    messageType: Schema.Literal('VERSION_UPDATE'),
    ...versionUpdateContent,
  }),
  Schema.Struct({
    ...payloadFields,
    messageType: Schema.Literal('REACTION'),
    ...reactionContent,
  }),
  Schema.Struct({
    ...payloadFields,
    messageType: Schema.Literal('HISTORY'),
    ...historyContent,
  }),
  Schema.Struct({...payloadFields, messageType: MessageTypeWithoutContent})
)
export type ChatMessagePayload = typeof ChatMessagePayload.Type

const chatMessageFields = {
  ...commonMessageFields,
  text: Schema.String,
  myVexlToken: Schema.optional(VexlNotificationToken),
  senderPublicKey: PublicKeyPemBase64,
}

export const TextChatMessage = Schema.Struct({
  ...chatMessageFields,
  messageType: Schema.Literal('MESSAGE'),
  ...textContent,
  // A picked image until it is uploaded as `imageAttachment`, or an image
  // received before images moved to `imageAttachment`
  image: Schema.optional(UriString),
  // A restored chat image that exists only on the other device
  imageUnavailable: Schema.optional(Schema.Boolean),
})
export type TextChatMessage = typeof TextChatMessage.Type

export const MessagingRequestChatMessage = Schema.Struct({
  ...chatMessageFields,
  messageType: Schema.Literal('REQUEST_MESSAGING'),
  ...messagingRequestContent,
})
export type MessagingRequestChatMessage =
  typeof MessagingRequestChatMessage.Type

const IdentityRevealMessage = Schema.Struct({
  ...chatMessageFields,
  messageType: IdentityRevealType,
  ...identityRevealContent,
})

export const TradeChecklistChatMessage = Schema.Struct({
  ...chatMessageFields,
  messageType: Schema.Literal('TRADE_CHECKLIST_UPDATE'),
  ...tradeChecklistContent,
})
export type TradeChecklistChatMessage = typeof TradeChecklistChatMessage.Type

const InactivityReminderMessage = Schema.Struct({
  ...chatMessageFields,
  messageType: Schema.Literal('INACTIVITY_REMINDER'),
})

/**
 * Stored on the device, so every message stored by an older app must stay
 * decodable: a single one that isn't resets the whole messaging state.
 */
export const ChatMessage = Schema.Union(
  TextChatMessage,
  MessagingRequestChatMessage,
  IdentityRevealMessage,
  Schema.Struct({
    ...chatMessageFields,
    messageType: ContactRevealType,
    ...contactRevealContent,
  }),
  TradeChecklistChatMessage,
  Schema.Struct({
    ...chatMessageFields,
    messageType: Schema.Literal('VERSION_UPDATE'),
    ...versionUpdateContent,
    // Shows the otherwise hidden message in the chat
    forceShow: Schema.optional(Schema.Boolean),
  }),
  Schema.Struct({
    ...chatMessageFields,
    messageType: Schema.Literal('REACTION'),
    ...reactionContent,
  }),
  Schema.Struct({
    ...chatMessageFields,
    messageType: Schema.Literal('HISTORY'),
    ...historyContent,
  }),
  InactivityReminderMessage,
  Schema.Struct({...chatMessageFields, messageType: MessageTypeWithoutContent})
)
export type ChatMessage = typeof ChatMessage.Type

// Reminders are local only, identity is now revealed in the trade checklist.
export type SendableChatMessage = Exclude<
  ChatMessage,
  typeof InactivityReminderMessage.Type | typeof IdentityRevealMessage.Type
>

export const Inbox = Schema.Struct({
  privateKey: PrivateKeyHolder,
  // if the user is author of the offer
  offerId: Schema.optional(OfferId),
  // If the user has requested the offer
  requestOfferId: Schema.optional(OfferId),
  // if the user is author of the note
  noteId: Schema.optional(NoteId),
  // If the user has responded to the note
  requestNoteId: Schema.optional(NoteId),
})
export type Inbox = typeof Inbox.Type

export const ChatOrigin = Schema.Union(
  Schema.Struct({
    type: Schema.Literal('myOffer'),
    offerId: OfferId,
    offer: Schema.optional(OneOfferInState),
  }),
  Schema.Struct({
    type: Schema.Literal('theirOffer'),
    offerId: OfferId,
    offer: Schema.optional(OneOfferInState),
  }),
  Schema.Struct({
    type: Schema.Literal('myNote'),
    noteId: NoteId,
    note: Schema.optional(OneNoteInState),
  }),
  Schema.Struct({
    type: Schema.Literal('theirNote'),
    noteId: NoteId,
    note: Schema.optional(OneNoteInState),
  }),
  Schema.Struct({type: Schema.Literal('unknown')})
)
export type ChatOrigin = typeof ChatOrigin.Type

export const ChatId = Schema.String.pipe(Schema.brand('ChatId'))
export type ChatId = typeof ChatId.Type

export function generateChatId(): ChatId {
  return Schema.decodeSync(ChatId)(generateUuid())
}

export const CalendarEventId = Schema.String.pipe(
  Schema.brand('CalendarEventId')
)
export type CalendarEventId = typeof CalendarEventId.Type

const chatFields = {
  id: ChatId,
  inbox: Inbox,
  origin: ChatOrigin,
  otherSide: ChatUserIdentity,
  isUnread: Schema.optionalWith(Schema.Boolean, {default: () => true}),
  lastMessageReadByOtherSideAt: Schema.optionalWith(UnixMilliseconds, {
    nullable: true,
  }),
  showInfoBar: Schema.optionalWith(Schema.Boolean, {default: () => true}),
  showVexlbotNotifications: Schema.optionalWith(Schema.Boolean, {
    default: () => true,
  }),
  showVexlbotInitialMessage: Schema.optionalWith(Schema.Boolean, {
    default: () => true,
  }),
  tradeChecklistCalendarEventId: Schema.optional(CalendarEventId),
  otherSideVersion: Schema.optional(VersionString),
  lastReportedVersion: Schema.optional(VersionString),
  otherSideVexlToken: Schema.optional(VexlNotificationToken),
  lastReportedVexlToken: Schema.optional(VexlNotificationToken),
  lastReadByOtherSide: Schema.optional(UnixMilliseconds),
  // Time of the last real message for which an INACTIVITY_REMINDER was already
  // inserted - ensures the reminder is inserted at most once per episode.
  inactivityReminderInsertedForMessageTime: Schema.optional(UnixMilliseconds),
}

export const Chat = Schema.transform(
  Schema.Struct({
    ...chatFields,
    // Apps <= 26.9.5 stored the other side's token only here, see https://github.com/vexl-it/vexl/issues/2124
    otherSideFcmCypher: Schema.optional(Schema.Unknown),
  }),
  Schema.typeSchema(Schema.Struct(chatFields)),
  {
    strict: true,
    decode: ({otherSideFcmCypher, ...chat}) => ({
      ...chat,
      otherSideVexlToken:
        chat.otherSideVexlToken ??
        (isVexlNotificationToken(otherSideFcmCypher)
          ? otherSideFcmCypher
          : undefined),
    }),
    encode: (chat) => chat,
  }
)
export type Chat = typeof Chat.Type

export const MessageCypher = Schema.String.pipe(Schema.brand('MessageCypher'))
export type MessageCypher = typeof MessageCypher.Type

export const ServerMessage = Schema.Struct({
  message: MessageCypher,
  senderPublicKey: PublicKeyPemBase64,
  receivedByServerAt: Schema.optional(UnixMilliseconds),
})
export type ServerMessage = typeof ServerMessage.Type

export const ChatMessageRequiringNewerVersion = Schema.Struct({
  uuid: ChatMessageId,
  messageType: Schema.Literal('REQUIRES_NEWER_VERSION'),
  serverMessage: ServerMessage,
  myVersion: Schema.optionalWith(VersionString, {nullable: true}),
  minimalRequiredVersion: VersionString,
  time: UnixMilliseconds,
  senderPublicKey: PublicKeyPemBase64,
  messageParsed: Schema.optional(Schema.Unknown),
  text: Schema.Literal('-'),
})
export type ChatMessageRequiringNewerVersion =
  typeof ChatMessageRequiringNewerVersion.Type

export const TYPING_INDICATION_TIMEOUT_MS = 5_000 // 5 seconds

export class TypingMessage extends Schema.TaggedClass<TypingMessage>(
  'TypingMessage'
)('TypingMessage', {
  typing: Schema.Boolean,
  myPublicKey: PublicKeyPemBase64,
}) {}

export const StreamOnlyChatMessagePayload = Schema.Union(TypingMessage)
export type StreamOnlyChatMessagePayload =
  typeof StreamOnlyChatMessagePayload.Type

export const StreamOnlyMessageCypher = Schema.String.pipe(
  Schema.brand('StreamOnlyMessageCypher')
)
export type StreamOnlyMessageCypher = typeof StreamOnlyMessageCypher.Type
