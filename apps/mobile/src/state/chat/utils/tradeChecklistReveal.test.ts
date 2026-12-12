import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {
  generateChatId,
  generateChatMessageId,
} from '@vexl-next/domain/src/general/messaging'
import {type TradeChecklistUpdate} from '@vexl-next/domain/src/general/tradeChecklist'
import {UserName} from '@vexl-next/domain/src/general/UserName.brand'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import sendMessage from '@vexl-next/resources-utils/src/chat/sendMessage'
import {Effect, Option, Schema, pipe} from 'effect'
import {filterMap, head, map} from 'effect/Array'
import {atom, createStore} from 'jotai'
import {
  addAmountActionAtom,
  submitTradeChecklistUpdatesActionAtom,
} from '../../../components/TradeChecklistFlow/atoms/updatesToBeSentAtom'
import {setParentChatActionAtom} from '../../tradeChecklist/atoms/fromChatAtoms'
import {updatesToBeSentAtom} from '../../tradeChecklist/atoms/updatesToBeSentAtom'
import {createEmptyTradeChecklistInState} from '../../tradeChecklist/domain'
import focusChatWithMessagesAtom from '../atoms/focusChatWithMessagesAtom'
import messagingStateAtom from '../atoms/messagingStateAtom'
import createSubmitChecklistUpdateActionAtom from '../atoms/sendTradeChecklistUpdateActionAtom'
import {
  dummyChatWithMessages,
  type ChatMessageWithState,
  type ChatWithMessages,
} from '../domain'
import addMessagesToChats from './addMessagesToChats'

jest.mock('@react-native-clipboard/clipboard', () => ({}))

jest.mock('../../../api', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  return {apiAtom: createAtom({chat: {}, notification: {}})}
})

jest.mock('../atoms/messagingStateAtom', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  return {__esModule: true, default: createAtom([])}
})

jest.mock('../atoms/createCommonConnectionsAtoms', () => ({
  createCommonConnectionsAtoms: () => ({}),
}))

jest.mock('../atoms/createFriendCheckAvailableAtom', () => ({
  createFriendCheckAvailableAtom: () => ({}),
}))

jest.mock('../../marketplace/atoms/offersState', () => ({}))

jest.mock('../../tradeChecklist/utils/amount', () => ({}))

jest.mock('../../../utils/localization/I18nProvider', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  return {translationAtom: createAtom({t: (key: string) => key})}
})

jest.mock('../../../components/GlobalDialog', () => ({}))

jest.mock('../../../components/LoadingOverlayProvider', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  return {
    withLoadingOverlayAtom: createAtom(null, () => (effect: unknown) => effect),
  }
})

jest.mock('@vexl-next/resources-utils/src/chat/sendMessage', () => {
  const {Effect: TestEffect} = jest.requireActual('effect')
  return {
    __esModule: true,
    default: jest.fn(() =>
      TestEffect.succeed({receivedByServerAt: 1789470000000})
    ),
  }
})

jest.mock('./myChatRecoveryProof', () => ({
  myChatRecoveryProofToShare: () => undefined,
}))

jest.mock('./scheduleTradeReminderIfNeeded', () => ({
  scheduleTradeReminderIfNeeded: () => (chat: ChatWithMessages) => chat,
}))

jest.mock('../../../utils/reportError', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock(
  'url-join',
  () =>
    (...parts: string[]) =>
      parts.join('/')
)

const timestamp = Schema.decodeUnknownSync(UnixMilliseconds)(1789470000000)
const requesterPhone =
  Schema.decodeUnknownSync(E164PhoneNumber)('+420777111222')
const responderPhone =
  Schema.decodeUnknownSync(E164PhoneNumber)('+420777333444')

function revealUpdate(
  status: 'REQUEST_REVEAL' | 'APPROVE_REVEAL' | 'DISAPPROVE_REVEAL',
  name: string,
  fullPhoneNumber: E164PhoneNumber
): TradeChecklistUpdate {
  return {
    identity: {
      status,
      timestamp,
      deanonymizedUser: {
        name: Schema.decodeUnknownSync(UserName)(name),
        partialPhoneNumber: '+420******222',
      },
    },
    contact: {status, timestamp, fullPhoneNumber},
  }
}

function freshChat(): ChatWithMessages {
  return {
    ...dummyChatWithMessages,
    chat: {...dummyChatWithMessages.chat, id: generateChatId()},
    messages: [],
    tradeChecklist: createEmptyTradeChecklistInState(),
  }
}

function received(
  update: TradeChecklistUpdate
): Extract<ChatMessageWithState, {state: 'received'}> {
  return {
    state: 'received',
    message: {
      uuid: generateChatMessageId(),
      messageType: 'TRADE_CHECKLIST_UPDATE',
      senderPublicKey: dummyChatWithMessages.chat.otherSide.publicKey,
      text: 'Checklist updated',
      time: timestamp,
      tradeChecklistUpdate: update,
    },
  }
}

function receive(
  chat: ChatWithMessages,
  ...updates: TradeChecklistUpdate[]
): ChatWithMessages {
  return pipe(
    addMessagesToChats([chat])(map(updates, received)),
    head,
    Option.getOrThrow
  )
}

const request = revealUpdate('REQUEST_REVEAL', 'Alice', requesterPhone)
const approval = revealUpdate('APPROVE_REVEAL', 'Bob', responderPhone)

beforeEach(() => {
  jest.clearAllMocks()
})

it('reveals both phones when the initial identity response also approves phone reveal', async () => {
  const store = createStore()
  const requester = atom(freshChat())
  const requestMessages = await Effect.runPromise(
    store.set(createSubmitChecklistUpdateActionAtom(requester), request)
  )
  const responder = atom(
    receive(
      freshChat(),
      ...filterMap(requestMessages, (message) =>
        message.state === 'receivedButRequiresNewerVersion'
          ? Option.none()
          : Option.fromNullable(message.message.tradeChecklistUpdate)
      )
    )
  )

  expect(store.get(responder).chat.otherSide.realLifeInfo).toBeUndefined()

  const responseMessages = await Effect.runPromise(
    store.set(createSubmitChecklistUpdateActionAtom(responder), approval)
  )
  const responderInfo = store.get(responder).chat.otherSide.realLifeInfo
  expect(responderInfo?.userName).toBe('Alice')
  expect(responderInfo?.fullPhoneNumber).toBe(requesterPhone)

  const [requesterAfterResponse] = addMessagesToChats([store.get(requester)])(
    map(
      responseMessages,
      (message): ChatMessageWithState =>
        message.state === 'receivedButRequiresNewerVersion'
          ? message
          : {...message, state: 'received'}
    )
  )
  expect(requesterAfterResponse?.chat.otherSide.realLifeInfo?.userName).toBe(
    'Bob'
  )
  expect(
    requesterAfterResponse?.chat.otherSide.realLifeInfo?.fullPhoneNumber
  ).toBe(responderPhone)
  expect(sendMessage).toHaveBeenCalledTimes(4)
})

it.each(['identity first', 'contact first', 'same batch'])(
  'keeps an approved phone when identity and contact arrive %s',
  (delivery) => {
    const identity = {identity: approval.identity}
    const contact = {contact: approval.contact}
    const chat =
      delivery === 'same batch'
        ? receive(freshChat(), contact, identity)
        : delivery === 'identity first'
          ? receive(receive(freshChat(), identity), contact)
          : receive(receive(freshChat(), contact), identity)

    expect(chat.chat.otherSide.realLifeInfo?.userName).toBe('Bob')
    expect(chat.chat.otherSide.realLifeInfo?.fullPhoneNumber).toBe(
      responderPhone
    )
  }
)

it.each(['omit', 'decline'])(
  'does not reveal the requested phone when the identity response chooses to %s it',
  async (choice) => {
    const store = createStore()
    const chat = atom(receive(freshChat(), request))
    await Effect.runPromise(
      store.set(createSubmitChecklistUpdateActionAtom(chat), {
        identity: approval.identity,
        ...(choice === 'decline'
          ? {
              contact: {
                ...approval.contact,
                timestamp,
                status: 'DISAPPROVE_REVEAL',
              },
            }
          : {}),
      })
    )
    expect(store.get(chat).chat.otherSide.realLifeInfo?.userName).toBe('Alice')
    expect(
      store.get(chat).chat.otherSide.realLifeInfo?.fullPhoneNumber
    ).toBeUndefined()

    const sentContacts = pipe(
      jest.mocked(sendMessage).mock.calls,
      filterMap(([{message}]) =>
        Option.fromNullable(message.tradeChecklistUpdate?.contact)
      )
    )
    if (choice === 'decline') {
      expect(sentContacts).toEqual([{status: 'DISAPPROVE_REVEAL', timestamp}])
    } else {
      expect(sentContacts).toEqual([])
    }
  }
)

it('does not reveal a phone included in a declined incoming contact update', () => {
  const chat = receive(
    {
      ...freshChat(),
      tradeChecklist: {
        ...createEmptyTradeChecklistInState(),
        contact: {sent: approval.contact},
      },
    },
    {identity: approval.identity},
    {
      contact: {
        ...approval.contact,
        timestamp,
        status: 'DISAPPROVE_REVEAL',
      },
    }
  )
  expect(chat.chat.otherSide.realLifeInfo?.userName).toBe('Bob')
  expect(chat.chat.otherSide.realLifeInfo?.fullPhoneNumber).toBeUndefined()
})

it('stores a phone revealed on its own in a fresh chat', () => {
  const chat = receive(
    {
      ...freshChat(),
      tradeChecklist: {
        ...createEmptyTradeChecklistInState(),
        contact: {
          sent: {...request.contact, timestamp, status: 'REQUEST_REVEAL'},
        },
      },
    },
    {contact: approval.contact}
  )
  expect(chat.chat.otherSide.realLifeInfo?.userName).toBeUndefined()
  expect(chat.chat.otherSide.realLifeInfo?.fullPhoneNumber).toBe(responderPhone)
})

it('preserves an already revealed phone without checklist contact history', () => {
  const previouslyRevealed = {
    ...receive(freshChat(), approval),
    tradeChecklist: createEmptyTradeChecklistInState(),
  }
  expect(receive(previouslyRevealed, {}).chat.otherSide.realLifeInfo).toEqual(
    previouslyRevealed.chat.otherSide.realLifeInfo
  )
  const refreshed = receive(previouslyRevealed, {identity: approval.identity})
  expect(refreshed.chat.otherSide.realLifeInfo?.fullPhoneNumber).toBe(
    responderPhone
  )
})

function chatWithEarlierApprovals(): ChatWithMessages {
  return {
    ...freshChat(),
    tradeChecklist: {
      ...createEmptyTradeChecklistInState(),
      identity: {sent: approval.identity},
      contact: {sent: approval.contact},
    },
  }
}

it('does not reuse earlier sent approvals to reveal a new incoming request', () => {
  const chat = receive(chatWithEarlierApprovals(), request)
  expect(chat.chat.otherSide.realLifeInfo).toBeUndefined()
})

it.each(['unrelated', 'identity only'])(
  'keeps the previously revealed phone when a new request is followed by an %s send',
  async (choice) => {
    const store = createStore()
    const earlier = receive(chatWithEarlierApprovals(), approval)
    const chat = atom(receive(earlier, request))
    expect(store.get(chat).chat.otherSide.realLifeInfo).toEqual(
      earlier.chat.otherSide.realLifeInfo
    )
    await Effect.runPromise(
      store.set(
        createSubmitChecklistUpdateActionAtom(chat),
        choice === 'identity only'
          ? {identity: approval.identity}
          : {network: {timestamp}}
      )
    )

    expect(store.get(chat).chat.otherSide.realLifeInfo?.userName).toBe(
      choice === 'identity only' ? 'Alice' : 'Bob'
    )
    expect(store.get(chat).chat.otherSide.realLifeInfo?.fullPhoneNumber).toBe(
      responderPhone
    )
  }
)

it('reveals a later request when the current send explicitly approves it', async () => {
  const store = createStore()
  const chat = atom(receive(chatWithEarlierApprovals(), request))
  await Effect.runPromise(
    store.set(createSubmitChecklistUpdateActionAtom(chat), approval)
  )

  expect(store.get(chat).chat.otherSide.realLifeInfo?.userName).toBe('Alice')
  expect(store.get(chat).chat.otherSide.realLifeInfo?.fullPhoneNumber).toBe(
    requesterPhone
  )
})

function delayNextSend(): {started: Promise<void>; release: () => void} {
  const originalSend = pipe(
    jest.mocked(sendMessage).getMockImplementation(),
    Option.fromNullable,
    Option.getOrThrow
  )
  let releaseSend = (): void => undefined
  const blockedSend = new Promise<void>((resolve) => {
    releaseSend = resolve
  })
  let signalStarted = (): void => undefined
  const sendStarted = new Promise<void>((resolve) => {
    signalStarted = resolve
  })
  jest.mocked(sendMessage).mockImplementationOnce((args) =>
    pipe(
      Effect.sync(signalStarted),
      Effect.andThen(
        Effect.promise(async () => {
          await blockedSend
        })
      ),
      Effect.andThen(originalSend(args))
    )
  )
  return {started: sendStarted, release: releaseSend}
}

it('approves the captured request when another request arrives during the send', async () => {
  const store = createStore()
  const chat = atom(receive(freshChat(), request))
  const {started, release} = delayNextSend()

  const sending = Effect.runPromise(
    store.set(createSubmitChecklistUpdateActionAtom(chat), approval)
  )
  await started
  const replacement = revealUpdate('REQUEST_REVEAL', 'Carol', responderPhone)
  store.set(chat, receive(store.get(chat), replacement))
  expect(store.get(chat).chat.otherSide.realLifeInfo).toBeUndefined()
  release()
  await sending

  expect(store.get(chat).tradeChecklist.identity.received).toEqual(
    replacement.identity
  )
  expect(store.get(chat).chat.otherSide.realLifeInfo?.userName).toBe('Alice')
  expect(store.get(chat).chat.otherSide.realLifeInfo?.fullPhoneNumber).toBe(
    requesterPhone
  )
})

it.each(['before', 'during'])(
  'keeps the send in its originating chat when the active chat switches %s sending',
  async (switchTiming) => {
    const store = createStore()
    const origin = receive(freshChat(), request)
    const blockedMessage = received({})
    const other: ChatWithMessages = {
      ...freshChat(),
      chat: {
        ...origin.chat,
        id: generateChatId(),
        otherSide: {publicKey: generatePrivateKey().publicKeyPemBase64},
      },
      messages: [
        {
          ...blockedMessage,
          state: 'received',
          message: {...blockedMessage.message, messageType: 'BLOCK_CHAT'},
        },
      ],
    }
    const inbox = origin.chat.inbox
    const inboxKey = inbox.privateKey.publicKeyPemBase64
    const originIds = {chatId: origin.chat.id, inboxKey}
    const otherIds = {chatId: other.chat.id, inboxKey}
    const originAtom = focusChatWithMessagesAtom(originIds)
    const otherAtom = focusChatWithMessagesAtom(otherIds)
    store.set(messagingStateAtom, [{inbox, chats: [origin, other]}])
    store.set(setParentChatActionAtom, originIds)
    store.set(updatesToBeSentAtom, approval)
    const submit = store.set(submitTradeChecklistUpdatesActionAtom)
    const {started, release} = delayNextSend()
    const otherUpdate: TradeChecklistUpdate = {network: {timestamp}}

    function switchChat(): void {
      store.set(setParentChatActionAtom, otherIds)
      store.set(updatesToBeSentAtom, otherUpdate)
    }

    if (switchTiming === 'before') switchChat()
    const sending = Effect.runPromise(submit)
    if (switchTiming === 'during') {
      await started
      switchChat()
    }
    release()

    await expect(sending).resolves.toBe(true)
    expect(store.get(originAtom)?.messages).toHaveLength(
      origin.messages.length + 2
    )
    expect(store.get(originAtom)?.tradeChecklist.identity.sent).toEqual(
      approval.identity
    )
    expect(store.get(originAtom)?.chat.otherSide.realLifeInfo?.userName).toBe(
      'Alice'
    )
    expect(store.get(otherAtom)).toEqual(other)
    expect(store.get(updatesToBeSentAtom)).toBe(otherUpdate)
    expect(
      map(
        jest.mocked(sendMessage).mock.calls,
        ([{receiverPublicKey}]) => receiverPublicKey
      )
    ).toEqual([
      origin.chat.otherSide.publicKey,
      origin.chat.otherSide.publicKey,
    ])
  }
)

it('clears only the submitted entries that were left alone during the send', async () => {
  const store = createStore()
  const chat = receive(freshChat(), request)
  const inbox = chat.chat.inbox
  const ids = {
    chatId: chat.chat.id,
    inboxKey: inbox.privateKey.publicKeyPemBase64,
  }
  const chatAtom = focusChatWithMessagesAtom(ids)
  store.set(messagingStateAtom, [{inbox, chats: [chat]}])
  store.set(setParentChatActionAtom, ids)
  store.set(updatesToBeSentAtom, approval)
  const {started, release} = delayNextSend()

  const sending = Effect.runPromise(
    store.set(submitTradeChecklistUpdatesActionAtom)
  )
  await started
  const newerUpdate: TradeChecklistUpdate = {
    contact: request.contact,
    network: {timestamp},
  }
  store.set(updatesToBeSentAtom, {...approval, ...newerUpdate})
  release()

  await expect(sending).resolves.toBe(true)
  expect(store.get(chatAtom)?.tradeChecklist.contact.sent).toEqual(
    approval.contact
  )
  expect(store.get(chatAtom)?.messages).toHaveLength(chat.messages.length + 2)
  expect(store.get(updatesToBeSentAtom)).toEqual(newerUpdate)
})

it('queues the requested custom price as your price and preserves an absent price type', () => {
  const store = createStore()

  store.set(addAmountActionAtom, {btcAmount: 1, tradePriceType: 'custom'})
  expect(store.get(updatesToBeSentAtom).amount?.tradePriceType).toBe('your')

  store.set(addAmountActionAtom, {btcAmount: 1})
  expect(store.get(updatesToBeSentAtom).amount).not.toHaveProperty(
    'tradePriceType'
  )
})
