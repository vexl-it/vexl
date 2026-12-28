import {type CmsEvent} from '@vexl-next/domain/src/general/cms'
import {Array, Option} from 'effect'
import React from 'react'
import {type PageCopy} from '../../copy/pageCopy'
import {type Locale} from '../../i18n/locales'
import {formatEventDate, formatEventTime} from './events'

interface EventContext {
  readonly locale: Locale
  readonly t: PageCopy<'community'>
}

function EventItem({
  event,
  locale,
  t,
}: EventContext & {readonly event: CmsEvent}): React.JSX.Element {
  return (
    <div role="listitem" className="w-dyn-item past_event community-event">
      <div className="event-summary">
        <div className="event-date">{formatEventDate(event, locale)}</div>
        <div className="event-heading">
          <a href={event.link} className="event-link">
            {event.goldenGlasses ? (
              <img
                src="/wf/67c6d9feb725232e1f3b3f16_Group-687.png"
                loading="lazy"
                width={33}
                height={15}
                alt=""
              />
            ) : null}
            {event.name}
            <img
              loading="lazy"
              src="/wf/668532e78fff0b7f7b36c433_external-link_White.svg"
              alt=""
              className="image-18"
            />
          </a>
          {Option.isSome(event.organizer) ? (
            <span className="event-organizer">
              {t('events.organizer')} {event.organizer.value}
            </span>
          ) : null}
        </div>
        {Option.isSome(event.note) ? (
          <div className="event-note">{event.note.value}</div>
        ) : null}
      </div>
      <div className="event-details">
        {Array.map(event.speakers, (speaker, index) => (
          <div className="member-past" key={index}>
            {Option.isSome(speaker.imageUrl) ? (
              <img
                className="event-speaker-photo"
                src={speaker.imageUrl.value}
                loading="lazy"
                width={28}
                height={28}
                alt=""
              />
            ) : null}
            {speaker.name}
          </div>
        ))}
        <div className="info-past">{event.venue}</div>
        <div className="info-past">{formatEventTime(event)}</div>
      </div>
    </div>
  )
}

/** A Webflow CMS list of events with its empty state and pagination. */
export function EventList({
  events,
  locale,
  t,
  previousHref,
  nextHref,
}: EventContext & {
  readonly events: readonly CmsEvent[]
  readonly previousHref?: string
  readonly nextHref?: string
}): React.JSX.Element {
  return (
    <div className="w-dyn-list">
      {Array.isNonEmptyReadonlyArray(events) ? (
        <div role="list" className="w-dyn-items">
          {Array.map(events, (event) => (
            <EventItem key={event.id} event={event} locale={locale} t={t} />
          ))}
        </div>
      ) : (
        <div className="empty-state-2 w-dyn-empty">
          <div className="text-block-14">{t('events.empty')}</div>
        </div>
      )}
      <div
        role="navigation"
        {...t.attr('aria-label', 'events.paginationLabel')}
        className="w-pagination-wrapper"
      >
        {previousHref ? (
          <a
            href={previousHref}
            {...t.attr('aria-label', 'events.previousPageLabel')}
            className="w-pagination-previous previous-2"
          >
            <div className="text-block-16 w-inline-block">
              {t('events.showNewer')}
            </div>
          </a>
        ) : null}
        {nextHref ? (
          <a
            href={nextHref}
            {...t.attr('aria-label', 'events.nextPageLabel')}
            className="w-pagination-next next-2"
          >
            <div className="text-block-15 w-inline-block">
              {t('events.showOlder')}
              <br />
            </div>
          </a>
        ) : null}
      </div>
    </div>
  )
}
