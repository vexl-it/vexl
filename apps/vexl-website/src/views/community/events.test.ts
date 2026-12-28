import {CmsEvent} from '@vexl-next/domain/src/general/cms'
import {Schema} from 'effect'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {loadPublishedEvents} from '../../content/contentService'
import {formatEventDate, loadEvents} from './events'

vi.mock('../../content/contentService', () => ({loadPublishedEvents: vi.fn()}))

const meetup = (endDate?: string): CmsEvent =>
  Schema.decodeUnknownSync(CmsEvent)({
    id: 'meetup',
    name: 'Meetup',
    link: 'https://vexl.it',
    venue: 'Prague',
    startDate: '2026-12-31T18:00:00Z',
    endDate,
    speakers: [],
    goldenGlasses: false,
    status: 'published',
  })

describe('community event dates', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows one date with the year for an open-ended or same-day meetup', () => {
    expect(formatEventDate(meetup(), 'en')).toBe('Thu, Dec 31, 2026')
    expect(formatEventDate(meetup('2026-12-31T21:00:00Z'), 'en')).toBe(
      'Thu, Dec 31, 2026'
    )
  })

  it('shows both years when the end crosses midnight in Prague', () => {
    const event = meetup('2026-12-31T23:30:00Z')
    expect(formatEventDate(event, 'en')).toMatch(/Dec 31, 2026.*Jan 1, 2027/)
    expect(formatEventDate(event, 'cs')).toMatch(/2026.*2027/)
  })

  it('keeps an event upcoming through its last Prague day', async () => {
    const event = meetup('2026-12-31T23:30:00Z')
    vi.mocked(loadPublishedEvents).mockResolvedValue([event])
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T22:59:59Z'))
    expect((await loadEvents()).upcoming).toEqual([event])
    vi.setSystemTime(new Date('2027-01-01T23:00:00Z'))
    expect((await loadEvents()).past).toEqual([event])
  })
})
