import {type OfferLocation} from '@vexl-next/domain/src/general/offers'
import {type MeetingLocationChatMessage} from '@vexl-next/domain/src/general/tradeChecklist'
import {
  latitudeHelper,
  longitudeDeltaToMeters,
  longitudeHelper,
  metersToLatitudeDelta,
} from '@vexl-next/domain/src/utility/geoCoordinates'
import {Array, Option, Order, pipe} from 'effect'
import {type ChatWithMessages} from '../chat/domain'
import {type DraftPlace} from './draft'

/** The whole area of an offer. The address is what older apps show. */
export function placeAround(
  {latitude, longitude, placeId, radius}: OfferLocation,
  name: string,
  address: string
): DraftPlace {
  const latitudeRadius = metersToLatitudeDelta(
    longitudeDeltaToMeters(radius, latitude)
  )
  return {
    placeId,
    address,
    latitude,
    longitude,
    area: {name, radius},
    viewport: {
      northeast: {
        latitude: latitudeHelper.add(latitude, latitudeRadius),
        longitude: longitudeHelper.add(longitude, radius),
      },
      southwest: {
        latitude: latitudeHelper.subtract(latitude, latitudeRadius),
        longitude: longitudeHelper.subtract(longitude, radius),
      },
    },
  }
}

/** Accepting their place sends it back, but it stays theirs. */
function isMyPlace(
  {latitude, longitude}: DraftPlace,
  messages: ChatWithMessages['messages']
): boolean {
  return pipe(
    messages,
    Array.findFirst(({message}) => {
      const place =
        message.messageType === 'TRADE_CHECKLIST_UPDATE'
          ? message.tradeChecklistUpdate?.location?.data
          : undefined
      return place?.latitude === latitude && place.longitude === longitude
    }),
    Option.exists(({state}) => state === 'sent')
  )
}

/** Places I suggested before, in any chat. They never leave this phone. */
export function recentPlaces(
  chats: readonly ChatWithMessages[],
  count: number
): readonly DraftPlace[] {
  return pipe(
    chats,
    Array.filterMap(({messages, tradeChecklist}) =>
      pipe(
        Option.fromNullable(tradeChecklist.location.sent),
        Option.filter(({data}) => !data.area && isMyPlace(data, messages))
      )
    ),
    Array.sort(
      Order.reverse(
        Order.mapInput(
          Order.number,
          ({timestamp}: MeetingLocationChatMessage) => timestamp
        )
      )
    ),
    Array.map(({data}): DraftPlace => ({...data, note: undefined})),
    Array.dedupeWith((a, b) => a.address === b.address),
    Array.take(count)
  )
}
