import {ServerMessage} from '@vexl-next/domain/src/general/messaging'
import {NotePrivatePart} from '@vexl-next/domain/src/general/notes'
import {NewChatMessageNoticeNotificationData} from '@vexl-next/domain/src/general/notifications'
import {OfferPrivatePart} from '@vexl-next/domain/src/general/offers'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {Either, Option, Schema} from 'effect'
import {parseChatMessage} from './chat/utils/parseChatMessage'
import serializeChatMessage from './chat/utils/serializeChatMessage'

describe('Effect v3 payloads', () => {
  it('preserves the chat history wire keys and keeps the sender out of the encrypted body', () => {
    const payload = {
      uuid: '00000000-0000-4000-8000-000000000001',
      time: 1700000000001,
      text: '-',
      messageType: 'HISTORY',
      myFcmCypher: 'vexl_nt_fixture',
      historyRecoveryProof: 'YWJj',
      history: [
        {
          uuid: '00000000-0000-4000-8000-000000000002',
          author: 'them',
          messageType: 'MESSAGE',
          text: 'hello',
          time: 1700000000000,
        },
      ],
    }
    const result = parseChatMessage({
      appVersion: Schema.decodeSync(VersionString)('26.8.0'),
      serverMessage: Schema.decodeSync(ServerMessage)({
        message: 'ciphertext',
        senderPublicKey: 'peer',
      }),
    })(JSON.stringify(payload))

    if (result._tag === 'Left') throw new Error(result.left._tag)
    expect(result.right.myVexlToken).toBe(payload.myFcmCypher)
    expect(result.right.senderPublicKey).toBe('peer')
    if (result.right.messageType !== 'HISTORY') throw new Error('Not a history')
    const json = Either.getOrThrow(serializeChatMessage(result.right))
    expect(JSON.parse(json)).toEqual(payload)
  })

  it('applies defaults when reading legacy private offer and note payloads', () => {
    const legacy = {
      commonFriends: ['fixture'],
      friendLevel: ['SECOND_DEGREE'],
      symmetricKey: 'fixture-key',
    }
    const json = JSON.stringify(legacy)
    const offer = Schema.decodeSync(Schema.parseJson(OfferPrivatePart))(json)
    const note = Schema.decodeSync(Schema.parseJson(NotePrivatePart))(json)
    const common = {...legacy, verifiedCommonFriends: []}
    const expectedOffer = {...common, clubIds: []}
    const expectedNote = {...common, viaRepost: false}
    expect(offer).toEqual(expectedOffer)
    expect(note).toEqual(expectedNote)
    expect(Schema.encodeSync(OfferPrivatePart)(offer)).toStrictEqual(
      expectedOffer
    )
    expect(Schema.encodeSync(NotePrivatePart)(note)).toStrictEqual(expectedNote)
  })

  it('keeps absent tracking IDs and explicit false flags distinct on the wire', () => {
    const wire = {
      _tag: 'NewChatMessageNoticeNotificationData',
      targetToken: 'vexl_nt_fixture',
      sentAt: '1700000000000',
      includesSystemNotification: 'true',
      systemNotificationSent: 'false',
    }
    const data = Schema.decodeUnknownSync(NewChatMessageNoticeNotificationData)(
      wire
    )
    expect(data.sentAt).toBe(1700000000000)
    expect(data.includesSystemNotification).toBe(true)
    expect(data.systemNotificationSent).toEqual(Option.some(false))
    expect(data.trackingId).toEqual(Option.none())
    expect(
      Schema.encodeSync(NewChatMessageNoticeNotificationData)(data)
    ).toStrictEqual(wire)
  })
})
