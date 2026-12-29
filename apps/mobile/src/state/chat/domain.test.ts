import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {Schema} from 'effect'
import {OffersState} from '../marketplace/domain'
import {ChatMessageWithState, MessagingState} from './domain'

jest.mock('../../utils/reportError', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('url-join', () => jest.fn())

const VEXL_TOKEN = 'vexl_nt_legacy'
const NEW_VEXL_TOKEN = 'vexl_nt_new'

function persistedChat(
  id: string,
  chatFields: Record<string, unknown>
): unknown {
  return {
    chat: {
      id,
      inbox: {privateKey: generatePrivateKey()},
      origin: {type: 'unknown'},
      otherSide: {publicKey: generatePrivateKey().publicKeyPemBase64},
      ...chatFields,
    },
    messages: [],
  }
}

describe('MessagingState chat token migration', () => {
  it('decodes chats persisted by older app versions', () => {
    const state = Schema.decodeUnknownSync(MessagingState)([
      {
        inbox: {privateKey: generatePrivateKey()},
        chats: [
          persistedChat('legacyToken', {otherSideFcmCypher: VEXL_TOKEN}),
          persistedChat('legacyCypher', {
            otherSideFcmCypher: 'EXPO_V2.someEncryptedCypher',
          }),
          persistedChat('bothKeys', {
            otherSideFcmCypher: VEXL_TOKEN,
            otherSideVexlToken: NEW_VEXL_TOKEN,
          }),
          persistedChat('noToken', {}),
        ],
      },
    ])

    const chats = state[0]?.chats.map(({chat}) => chat)
    expect(chats?.map((chat) => chat.otherSideVexlToken)).toEqual([
      VEXL_TOKEN,
      undefined,
      NEW_VEXL_TOKEN,
      undefined,
    ])
    expect(chats?.some((chat) => 'otherSideFcmCypher' in chat)).toBe(false)
  })

  it('encodes only the vexl token', () => {
    const state = Schema.decodeUnknownSync(MessagingState)([
      {
        inbox: {privateKey: generatePrivateKey()},
        chats: [persistedChat('legacyToken', {otherSideFcmCypher: VEXL_TOKEN})],
      },
    ])

    const encodedChat =
      Schema.encodeSync(MessagingState)(state)[0]?.chats[0]?.chat
    expect(encodedChat).toMatchObject({otherSideVexlToken: VEXL_TOKEN})
    expect(encodedChat).not.toHaveProperty('otherSideFcmCypher')
  })
})

describe('Stored chat messages', () => {
  const message = {
    uuid: '00000000-0000-4000-8000-000000000001',
    time: 1700000000000,
    text: 'hello',
    senderPublicKey: 'peer',
  }

  // One message that can't be read resets the whole messaging state, so all
  // chats would be lost. REACTION and HISTORY are left out because apps drop them
  // before storing.
  it.each([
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
    'REQUEST_HISTORY',
    'INACTIVITY_REMINDER',
  ])('reads %s stored with only the always present fields', (messageType) => {
    expect(
      Schema.decodeUnknownSync(ChatMessageWithState)({
        state: 'received',
        message: {...message, messageType},
      })
    ).toMatchObject({message: {...message, messageType}})
  })

  it.each([
    {
      messageType: 'MESSAGE',
      image: 'file:///image.jpg',
      imageUnavailable: true,
      repliedTo: {text: 'earlier', messageAuthor: 'me'},
    },
    {
      messageType: 'APPROVE_REVEAL',
      image: 'file:///image.jpg',
      deanonymizedUser: {name: 'Satoshi', partialPhoneNumber: '+420 *** 456'},
    },
    {
      messageType: 'APPROVE_CONTACT_REVEAL',
      deanonymizedUser: {name: 'Satoshi', fullPhoneNumber: '+420733333333'},
    },
    {
      messageType: 'REQUEST_MESSAGING',
      commonFriends: ['hash'],
      verifiedCommonFriends: ['hash'],
      friendLevel: ['FIRST_DEGREE'],
      goldenAvatarType: 'BACKGROUND_AND_GLASSES',
      senderClubsUuids: ['00000000-0000-4000-8000-000000000003'],
      myVexlToken: VEXL_TOKEN,
    },
    {
      messageType: 'TRADE_CHECKLIST_UPDATE',
      tradeChecklistUpdate: {
        network: {timestamp: 1700000000000, btcNetwork: 'LIGHTING'},
      },
    },
    {messageType: 'VERSION_UPDATE', forceShow: true},
  ])('stores $messageType unchanged', (content) => {
    const stored = {state: 'received', message: {...message, ...content}}

    expect(
      Schema.encodeSync(ChatMessageWithState)(
        Schema.decodeUnknownSync(ChatMessageWithState)(stored)
      )
    ).toEqual(stored)
  })
})

function persistedOffer(fcmCypher: string): unknown {
  return {
    offerInfo: {
      id: 1,
      offerId: 'offerId',
      privatePart: {
        commonFriends: [],
        friendLevel: ['FIRST_DEGREE'],
        symmetricKey: 'symmetric-key',
      },
      publicPart: {
        offerPublicKey: generatePrivateKey().publicKeyPemBase64,
        location: [],
        offerDescription: 'offer',
        amountBottomLimit: 0,
        amountTopLimit: 100,
        feeState: 'WITHOUT_FEE',
        feeAmount: 0,
        locationState: ['ONLINE'],
        paymentMethod: ['BANK'],
        btcNetwork: ['LIGHTING'],
        currency: 'CZK',
        spokenLanguages: ['ENG'],
        offerType: 'SELL',
        activePriceState: 'NONE',
        activePriceValue: 0,
        activePriceCurrency: 'CZK',
        active: true,
        groupUuids: [],
        fcmCypher,
      },
      createdAt: '2026-01-01T00:00:00.000Z',
      modifiedAt: '2026-01-01T00:00:00.000Z',
    },
    flags: {},
  }
}

describe('Persisted offer fcmCypher', () => {
  it.each(['EXPO_V2.someEncryptedCypher', VEXL_TOKEN])(
    'drops %s from a chat origin offer',
    (fcmCypher) => {
      const state = Schema.decodeUnknownSync(MessagingState)([
        {
          inbox: {privateKey: generatePrivateKey()},
          chats: [
            persistedChat('theirOffer', {
              origin: {
                type: 'theirOffer',
                offerId: 'offerId',
                offer: persistedOffer(fcmCypher),
              },
            }),
          ],
        },
      ])

      const origin = state[0]?.chats[0]?.chat.origin
      expect(
        origin?.type === 'theirOffer' ? origin.offer?.offerInfo.publicPart : {}
      ).not.toHaveProperty('fcmCypher')
    }
  )

  it('drops a legacy cypher from the persisted offers list', () => {
    const state = Schema.decodeUnknownSync(OffersState)({
      offers: [persistedOffer('EXPO_V2.someEncryptedCypher')],
    })

    expect(state.offers[0]?.offerInfo.publicPart).not.toHaveProperty(
      'fcmCypher'
    )
  })
})
