import {type UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {DateTime} from 'luxon'
import {
  getCurrentLocale,
  type TFunction,
} from '../../../utils/localization/I18nProvider'
import {formatDate} from '../../../utils/localization/formatting'

/**
 * Builds the human readable expiry label for a note.
 *
 * The returned string is a plain snapshot for the given `now` - it is fine to
 * recompute it on every render.
 */
export function noteExpiryText(
  expiresAt: UnixMilliseconds,
  now: number,
  t: TFunction
): string {
  const expirationDateTime = DateTime.fromMillis(expiresAt)
  const nowDateTime = DateTime.fromMillis(now)
  const remainingDuration = expirationDateTime.diff(nowDateTime)
  const remainingMinutes = remainingDuration.as('minutes')

  if (remainingMinutes <= 0) {
    return t('offerForm.expiration.expiredOn', {
      expirationDate: formatDate(expiresAt, getCurrentLocale(), {
        dateStyle: 'short',
      }),
    })
  }

  if (remainingMinutes >= 60 * 24) {
    // "Tomorrow" only replaces the day-based label. Notes expiring on the
    // next calendar day with less than 24 hours left keep the more urgent
    // hour/minute countdown below.
    if (expirationDateTime.hasSame(nowDateTime.plus({days: 1}), 'day')) {
      return t('notes.expiry.expiresTomorrow')
    }

    return t('donations.expiresInDays', {
      count: Math.ceil(remainingMinutes / (60 * 24)),
    })
  }

  if (remainingMinutes >= 60) {
    return t('donations.expiresInHours', {
      count: remainingDuration.shiftTo('hours', 'minutes').hours,
    })
  }

  return t('donations.expiresInMinutes', {
    count: Math.max(1, remainingDuration.shiftTo('minutes', 'seconds').minutes),
  })
}
