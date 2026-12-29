/**
 * The words of one language. Every value is a small pattern: `|` separates
 * alternatives and `~` stands for any (or no) further letters, so `úter~` covers
 * úterý and úterka. Accents do not matter, both sides are folded.
 *
 * All packs were drafted by a non-native. A native speaker should check each of
 * them. A missing word is safe, the phone just stays quiet or asks.
 */
export interface LanguagePack {
  /** Sunday first. */
  readonly days: readonly string[]
  /** Sunday first. Often ordinary words ("so", "po"), so only trusted in "Mo-Mi". */
  readonly short?: readonly string[]
  readonly today: string
  readonly tomorrow: string
  readonly dayAfterTomorrow: string
  readonly weekend: string
  readonly weekdays: string
  readonly thisWeek: string
  readonly nextWeek: string
  /** Before a weekday it means the one of next week, without any doubt. */
  readonly nextDay?: string
  readonly any: string
  /** Next to a weekday these leave open which one is meant: ask. */
  readonly unclearBefore: string
  readonly unclearAfter: string
  /** Other days we do not calculate, like "in two weeks": ask. */
  readonly later: string
  /** January first. */
  readonly months: readonly string[]
  /** "except", before the day. */
  readonly except?: string
  /** "except", after the day. */
  readonly exceptAfter?: string
  /** A refusal, whatever language the sentence turns out to be in. */
  readonly not: string
  /** A refusal that is an ordinary word elsewhere, like the Czech "no". */
  readonly maybeNot?: string
  /** About the past or about every Monday. Proposes nothing. */
  readonly past: string
  readonly and: string
  /** Small words allowed in front of a day or an hour. */
  readonly prep?: string
  /** The "to" of "from 6 to 8". */
  readonly to: string
  /** Only with this word "6 and 8" is a range. */
  readonly between: string
  readonly at?: string
  readonly after?: string
  /** "after" that follows the hour, as in 18時以降. */
  readonly afterPost?: string
  readonly before?: string
  readonly beforePost?: string
  /** "o'clock", after the hour. */
  readonly hour?: string
  /** Halves and quarters. When one is left over, the time was half understood. */
  readonly half?: string
  /** One to twelve (or 24), as used for clock times. */
  readonly numbers: readonly string[]
  /** "Noon" used as an hour: "10 to noon". */
  readonly noonHour?: string
  /** Minutes added by words before the hour: "halb 7" is 7:00 minus 30. */
  readonly beforeHour?: ReadonlyArray<readonly [string, number]>
  /** Minutes added by words after the hour: "6 y media" is 6:00 plus 30. */
  readonly afterHour?: ReadonlyArray<readonly [string, number]>
  readonly morning: string
  readonly noon: string
  readonly afternoon: string
  readonly evening: string
  readonly thousand?: string
  /** "thousand" in front of the number, as in the Swahili "elfu 5". */
  readonly thousandBefore?: string
  /** Words about the price. An amount next to them needs a clear premium. */
  readonly price: string
  /** No spaces between words. */
  readonly dense?: boolean
  /** Counts hours from six in the morning: "saa 12 jioni" is 18:00. */
  readonly swahiliClock?: boolean
}
