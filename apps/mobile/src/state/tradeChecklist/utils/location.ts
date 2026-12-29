import {type MeetingLocationChatMessage} from '@vexl-next/domain/src/general/tradeChecklist'
import {
  latitudeDeltaToMeters,
  longitudeDeltaToMeters,
} from '@vexl-next/domain/src/utility/geoCoordinates'
import {UnixMilliseconds0} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {type TradeChecklistInState} from '../domain'

type MeetingLocationInState = TradeChecklistInState['location']

type Location = Omit<MeetingLocationChatMessage, 'timestamp'>

function isSamePin(a: Location, b: Location): boolean {
  return (
    a.data.latitude === b.data.latitude && a.data.longitude === b.data.longitude
  )
}

function isPickedFromAreaOf(
  pick: Location,
  {data: {area, latitude, longitude}}: Location
): boolean {
  if (!pick.pickedFromArea || !area) return false

  const metersNorth = latitudeDeltaToMeters(pick.data.latitude - latitude)
  const metersEast = longitudeDeltaToMeters(
    pick.data.longitude - longitude,
    latitude
  )
  return (
    Math.hypot(metersNorth, metersEast) <=
    longitudeDeltaToMeters(area.radius, latitude)
  )
}

export function isLocationAccepted(
  suggested: Location,
  answer: Location
): boolean {
  // Repeating an area does not say where in it to meet
  if (suggested.data.area && answer.data.area) return false
  return isSamePin(suggested, answer) || isPickedFromAreaOf(answer, suggested)
}

interface LocationDataToDisplay {
  by: 'me' | 'them'
  locationData: MeetingLocationChatMessage
  status: 'accepted' | 'pending'
}

export function getLatestMeetingLocationDataMessage(
  data: MeetingLocationInState
): LocationDataToDisplay | undefined {
  const sentLocationData = data.sent
  const receivedLocationData = data.received
  const sentTimestamp = data.sent?.timestamp ?? UnixMilliseconds0
  const receivedTimestamp = data.received?.timestamp ?? UnixMilliseconds0

  const status =
    sentLocationData &&
    receivedLocationData &&
    (sentTimestamp > receivedTimestamp
      ? isLocationAccepted(receivedLocationData, sentLocationData)
      : isLocationAccepted(sentLocationData, receivedLocationData))
      ? 'accepted'
      : 'pending'

  if (sentTimestamp > receivedTimestamp && sentLocationData) {
    return {
      by: 'me',
      locationData: sentLocationData,
      status,
    }
  }
  if (receivedTimestamp > sentTimestamp && receivedLocationData) {
    return {
      by: 'them',
      locationData: {
        ...receivedLocationData,
      },
      status,
    }
  }

  return undefined
}

export function getSubtitle(data: MeetingLocationInState): string | undefined {
  const latestLocationDataMessage = getLatestMeetingLocationDataMessage(data)
  if (latestLocationDataMessage?.status === 'accepted') {
    return `${latestLocationDataMessage.locationData.data.address}${
      latestLocationDataMessage.locationData.data.note
        ? ` \n${latestLocationDataMessage.locationData.data.note}`
        : ''
    }`
  }

  if (latestLocationDataMessage?.status === 'pending') {
    return `${latestLocationDataMessage.locationData.data.address}${
      latestLocationDataMessage.locationData.data.note
        ? ` \n${latestLocationDataMessage.locationData.data.note}`
        : ''
    }`
  }

  return undefined
}

export function locationSettled(data: MeetingLocationInState): boolean {
  return getLatestMeetingLocationDataMessage(data)?.status === 'accepted'
}

export function locationPending(data: MeetingLocationInState): boolean {
  return getLatestMeetingLocationDataMessage(data)?.status === 'pending'
}
