import {type AvailableDateTimeOption} from '@vexl-next/domain/src/general/tradeChecklist'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Array, Order, pipe, Schema} from 'effect'
import {DateTime} from 'luxon'

const HOUR = 60 * 60 * 1000
/** A whole day when the clocks go back. */
const LONGEST_RANGE = 25 * HOUR
const LATEST_TIME = DateTime.utc(9999).toMillis()
const PICK_STEP_MINUTES = 30

const toUnixMilliseconds = Schema.decodeSync(UnixMilliseconds)

/** Minutes since midnight. An exact time has the same `from` and `to`. */
export interface TimeOfDay {
  readonly from: number
  readonly to: number
}

/** A day on the phone's calendar, 'YYYY-MM-DD'. */
export type Day = string

interface Slot {
  readonly from: UnixMilliseconds
  readonly to: UnixMilliseconds
}

export function dayOf(time: number): Day {
  return DateTime.fromMillis(time).toFormat('yyyy-MM-dd')
}

export function dayToMillis(day: Day): number {
  return DateTime.fromISO(day).toMillis()
}

export function timeOfDayOf({from, to}: Slot): TimeOfDay {
  const minutes = (time: number): number => {
    const {hour, minute} = DateTime.fromMillis(time)
    return hour * 60 + minute
  }
  return {from: minutes(from), to: minutes(to)}
}

/** `minutes` can be 24:00 or more, which is in the next day. */
export function momentOf(day: Day, minutes: number): UnixMilliseconds {
  const date = DateTime.fromISO(day).plus({
    days: Math.floor(minutes / (24 * 60)),
  })
  return toUnixMilliseconds(
    date
      .set({hour: Math.floor(minutes / 60) % 24, minute: minutes % 60})
      .toMillis()
  )
}

/** The opposite of `momentOf`: midnight that ends the day is 24:00. */
export function exactTimeOn(day: Day, moment: UnixMilliseconds): TimeOfDay {
  const {days} = DateTime.fromMillis(moment)
    .startOf('day')
    .diff(DateTime.fromISO(day), 'days')
  const minutes = days * 24 * 60 + timeOfDayOf({from: moment, to: moment}).from
  return {from: minutes, to: minutes}
}

export function daysFrom(now: number, count: number): readonly Day[] {
  const today = DateTime.fromMillis(now).startOf('day')
  return Array.makeBy(count, (index) =>
    today.plus({days: index}).toFormat('yyyy-MM-dd')
  )
}

/** Today up to Sunday. */
export function restOfWeek(now: number): readonly Day[] {
  return daysFrom(now, 8 - DateTime.fromMillis(now).weekday)
}

function haveRanges(options: readonly AvailableDateTimeOption[]): boolean {
  return Array.some(options, ({from, to}) => to - from >= HOUR)
}

/**
 * Only options of an hour or more are time ranges. The time picker of the
 * checklist sends each exact time as `to`, with `from` at the start of the hour.
 */
export function slotsOf(
  options: readonly AvailableDateTimeOption[]
): readonly Slot[] {
  const areRanges = haveRanges(options)
  return pipe(
    options,
    Array.map(({from, to}): Slot => ({from: areRanges ? from : to, to})),
    Array.sort(Order.mapInput(Order.number, ({from}: Slot) => from))
  )
}

/** The other phone can send anything, but only these can be shown and picked. */
export function possibleOptions(
  options: readonly AvailableDateTimeOption[]
): readonly AvailableDateTimeOption[] {
  return Array.filter(
    options,
    ({from, to}) =>
      from <= to && to - from <= LONGEST_RANGE && to <= LATEST_TIME
  )
}

/** Exact times count only as they are, not the hour they came with. */
export function isInside(
  time: UnixMilliseconds,
  options: readonly AvailableDateTimeOption[]
): boolean {
  return Array.some(
    slotsOf(options),
    ({from, to}) => from <= time && time <= to
  )
}

export function upcomingOptions(
  options: readonly AvailableDateTimeOption[],
  now: number
): readonly AvailableDateTimeOption[] {
  return Array.filter(options, ({to}) => to > now)
}

export function exactTimeOf(
  options: readonly AvailableDateTimeOption[]
): UnixMilliseconds | undefined {
  const [slot, ...rest] = slotsOf(options)
  return slot && rest.length === 0 && slot.from === slot.to
    ? slot.to
    : undefined
}

export function exactOption(time: UnixMilliseconds): AvailableDateTimeOption {
  return {
    date: toUnixMilliseconds(
      DateTime.fromMillis(time).startOf('day').toMillis()
    ),
    from: time,
    to: time,
  }
}

/**
 * Leaves out what is already over. Older apps see no range in less than an hour,
 * unless there is a longer one, so exact times are sent instead.
 */
export function toOptions(
  days: readonly Day[],
  {from, to}: TimeOfDay,
  now: number
): readonly AvailableDateTimeOption[] {
  const options = pipe(
    days,
    Array.map((day): AvailableDateTimeOption => {
      const start = momentOf(day, from)
      return {
        date: momentOf(day, 0),
        from: from < to && start < now ? nextStep(now) : start,
        to: momentOf(day, to),
      }
    }),
    Array.filter((option) => option.to > now && option.from <= option.to)
  )
  return haveRanges(options)
    ? Array.filter(options, (option) => option.from < option.to)
    : Array.flatMap(options, (option) =>
        pipe(
          pickTimes(option),
          Array.append(option.to),
          Array.dedupe,
          Array.map(exactOption)
        )
      )
}

function pickTimes({from, to}: Slot): readonly UnixMilliseconds[] {
  const step = PICK_STEP_MINUTES * 60 * 1000
  return Array.makeBy(Math.floor((to - from) / step) + 1, (index) =>
    toUnixMilliseconds(from + index * step)
  )
}

function nextStep(now: number): UnixMilliseconds {
  const step = PICK_STEP_MINUTES * 60 * 1000
  return toUnixMilliseconds(Math.ceil(now / step) * step)
}

/** The exact times to choose from on one day. */
export function timesToPick(
  options: readonly AvailableDateTimeOption[],
  day: Day,
  now: number
): readonly UnixMilliseconds[] {
  return pipe(
    slotsOf(options),
    Array.filter(({from}) => dayOf(from) === day),
    Array.flatMap(pickTimes),
    Array.filter((time) => time > now),
    Array.dedupe
  )
}
