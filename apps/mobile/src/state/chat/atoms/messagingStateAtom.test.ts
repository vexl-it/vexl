import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {
  generateChatId,
  generateChatMessageId,
  type ChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {unixMillisecondsNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {HashSet, Schema} from 'effect'
import {createStore} from 'jotai'
import {storage} from '../../../utils/mmkv/effectMmkv'
import {
  MessagingState,
  type ChatWithMessages,
  type InboxInState,
} from '../domain'
import messagingStateAtom, {
  messagingStateAtomStorageAtom,
} from './messagingStateAtom'

jest.mock('react-native-mmkv')

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn()},
}))

jest.mock('../../../utils/reportError', () => ({
  __esModule: true,
  default: jest.fn(),
}))

const myKey = generatePrivateKey()
const theirKey = generatePrivateKey()
const emptyTradeChecklist = {
  dateAndTime: {},
  location: {},
  amount: {},
  network: {},
  identity: {},
  contact: {},
}

function chat(): ChatWithMessages {
  return {
    chat: {
      id: generateChatId(),
      inbox: {privateKey: myKey},
      otherSide: {publicKey: theirKey.publicKeyPemBase64},
      origin: {type: 'unknown'},
      isUnread: false,
      showInfoBar: true,
      showVexlbotInitialMessage: true,
      showVexlbotNotifications: true,
    },
    messages: [],
    hiddenMessagesIds: HashSet.empty(),
    tradeChecklist: emptyTradeChecklist,
    feedbackSubmitted: false,
    reactions: {},
  }
}

function savedMessagingState(): unknown {
  messagingStateAtomStorageAtom.flushNow()
  return JSON.parse(storage._storage.getString('messagingState') ?? '{}')
    .messagingState
}

afterEach(() => {
  storage._storage.remove('messagingState')
})

it('loads a legacy MMKV chat and saves it in the Effect v3 format', () => {
  const inbox = {
    privateKey: {publicKeyPemBase64: 'public', privateKeyPemBase64: 'private'},
  }
  const chatData = {
    id: 'chat',
    inbox,
    origin: {type: 'unknown'},
    otherSide: {publicKey: 'peer'},
  }
  const message = {
    uuid: '00000000-0000-4000-8000-000000000001',
    time: 1700000000000,
    text: 'hello',
    messageType: 'MESSAGE',
    senderPublicKey: 'peer',
  }
  const stored = {
    chat: {
      ...chatData,
      otherSideFcmCypher: 'vexl_nt_peer',
      lastMessageReadByOtherSideAt: null,
    },
    messages: [{state: 'received', message}],
    hiddenMessagesIds: [message.uuid],
  }
  storage._storage.set(
    'messagingState',
    JSON.stringify({
      messagingState: [{inbox, chats: [stored]}],
      lastDecodedSemver: null,
      ___author_id: 'old-writer',
    })
  )

  const store = createStore()
  const unsubscribe = store.sub(messagingStateAtom, () => {})
  const state = store.get(messagingStateAtom)
  unsubscribe()
  expect(state[0]?.chats[0]?.hiddenMessagesIds).toEqual(
    HashSet.make(message.uuid)
  )
  store.set(messagingStateAtom, [...state])
  messagingStateAtomStorageAtom.flushNow()
  expect(
    JSON.parse(storage._storage.getString('messagingState') ?? '{}')
  ).toEqual({
    messagingState: [
      {
        inbox,
        chats: [
          {
            ...stored,
            chat: {
              ...chatData,
              isUnread: true,
              showInfoBar: true,
              showVexlbotInitialMessage: true,
              showVexlbotNotifications: true,
              otherSideVexlToken: 'vexl_nt_peer',
            },
            feedbackSubmitted: false,
            reactions: {},
            tradeChecklist: emptyTradeChecklist,
          },
        ],
      },
    ],
  })
})

it('saves the current version of chats and messages that changed since the last save', () => {
  const store = createStore()
  const message: ChatMessage = {
    uuid: generateChatMessageId(),
    text: 'hi',
    time: unixMillisecondsNow(),
    messageType: 'MESSAGE',
    senderPublicKey: myKey.publicKeyPemBase64,
  }
  const changingChat: ChatWithMessages = {
    ...chat(),
    messages: [{state: 'sending', message}],
  }
  const unchangedChat = chat()
  const inbox: InboxInState = {
    inbox: {privateKey: myKey},
    chats: [changingChat, unchangedChat],
  }

  store.set(messagingStateAtom, [inbox])
  expect(savedMessagingState()).toEqual(
    Schema.encodeSync(MessagingState)([inbox])
  )

  const changedChat: ChatWithMessages = {
    ...changingChat,
    messages: [{state: 'sent', message}],
    hiddenMessagesIds: HashSet.make(message.uuid),
  }
  const changedState = [{...inbox, chats: [changedChat, unchangedChat]}]

  store.set(messagingStateAtom, changedState)
  expect(savedMessagingState()).toEqual(
    Schema.encodeSync(MessagingState)(changedState)
  )
})
