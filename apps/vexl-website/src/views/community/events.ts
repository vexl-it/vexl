import {type CmsEvent} from '@vexl-next/domain/src/general/cms'
import {Array, Option, Order, pipe} from 'effect'
import {loadPublishedEvents} from '../../content/contentService'
import {type Locale} from '../../i18n/locales'

const PAGE_SIZE = 5
/** The CMS stores instants; the live site showed them in Prague time. */
const TIME_ZONE = 'Europe/Prague'

const byStart = Order.mapInput(Order.Date, (event: CmsEvent) => event.startDate)

/** `YYYY-MM-DD` in Prague. */
const pragueDay = (date: Date): string =>
  date.toLocaleDateString('en-CA', {timeZone: TIME_ZONE})

export function pastEventsPageCount(past: readonly CmsEvent[]): number {
  return Math.max(1, Math.ceil(past.length / PAGE_SIZE))
}

export function communityPagePath(page: number): string {
  return page === 1 ? '/community' : `/community/page/${page}`
}

export interface Events {
  /** Soonest first; includes events still running today. */
  readonly upcoming: readonly CmsEvent[]
  /** Newest first. */
  readonly past: readonly CmsEvent[]
}

export async function loadEvents(): Promise<Events> {
  const today = pragueDay(new Date())
  const [past, upcoming] = Array.partition(
    await loadPublishedEvents(),
    (event) => pragueDay(lastDay(event)) >= today
  )
  return {
    upcoming: Array.sort(upcoming, byStart),
    past: Array.sort(past, Order.reverse(byStart)),
  }
}

export interface EventsPage {
  readonly upcoming: readonly CmsEvent[]
  readonly past: readonly CmsEvent[]
  readonly previousPage?: number
  readonly nextPage?: number
}

/** Upcoming events, then one page of past events. */
export function eventsPage({upcoming, past}: Events, page: number): EventsPage {
  return {
    upcoming,
    past: pipe(past, Array.drop((page - 1) * PAGE_SIZE), Array.take(PAGE_SIZE)),
    previousPage: page > 1 ? page - 1 : undefined,
    nextPage: page * PAGE_SIZE < past.length ? page + 1 : undefined,
  }
}

const lastDay = (event: CmsEvent): Date =>
  Option.getOrElse(event.endDate, () => event.startDate)

export function formatEventDate(event: CmsEvent, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: TIME_ZONE,
  }).formatRange(event.startDate, lastDay(event))
}

const time = new Intl.DateTimeFormat('cs-CZ', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: TIME_ZONE,
})

export function formatEventTime(event: CmsEvent): string {
  const start = time.format(event.startDate)
  return Option.match(event.endDate, {
    onNone: () => start,
    onSome: (end) => `${start}–${time.format(end)}`,
  })
}
