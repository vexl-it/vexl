const DAY = 24 * 60 * 60 * 1000
const FURTHEST_DATE = 180

/** Days are counted from today, which is 0. Weekdays start with Sunday as 0. */
export interface Calendar {
  readonly weekdayOf: (offset: number) => number
  readonly upcoming: (weekday: number) => number
  readonly inNextWeek: (weekday: number) => number
  /** Today up to Sunday. */
  readonly restOfWeek: readonly number[]
  readonly nextWeek: readonly number[]
  /** Undefined for days that do not exist, are over or are too far away. */
  readonly dateOffset: (
    day: number,
    month: number,
    year?: number
  ) => number | undefined
}

export function isWeekend(weekday: number): boolean {
  return weekday === 0 || weekday === 6
}

export function offsetsBetween(from: number, to: number): readonly number[] {
  return Array.from({length: to - from + 1}, (_, index) => from + index)
}

export function createCalendar(now: number): Calendar {
  const today = new Date(now)
  const weekday = today.getDay()
  const sunday = (7 - weekday) % 7
  const midnight = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  )

  const offsetInYear = (
    day: number,
    month: number,
    year: number
  ): number | undefined => {
    const date = new Date(Date.UTC(year, month - 1, day))
    const exists = date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    const offset = (date.getTime() - midnight) / DAY
    return exists && offset >= 0 && offset <= FURTHEST_DATE ? offset : undefined
  }

  return {
    weekdayOf: (offset) => (weekday + offset) % 7,
    upcoming: (wanted) => (wanted - weekday + 7) % 7,
    inNextWeek: (wanted) => sunday + 1 + ((wanted + 6) % 7),
    restOfWeek: offsetsBetween(0, sunday),
    nextWeek: offsetsBetween(sunday + 1, sunday + 7),
    dateOffset: (day, month, year) =>
      year === undefined
        ? (offsetInYear(day, month, today.getFullYear()) ??
          offsetInYear(day, month, today.getFullYear() + 1))
        : offsetInYear(day, month, year),
  }
}
