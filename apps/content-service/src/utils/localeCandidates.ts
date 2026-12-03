import {Array, pipe, Record, String, type Option} from 'effect'

/** The exact locale first, then its base language (`cs-CZ`, `en_dev` -> `cs`, `en`). */
export const localeCandidates = (
  locale: string
): readonly [exact: string, baseLanguage: string] => [
  locale,
  pipe(locale, String.toLowerCase, String.split(/[-_]/), Array.headNonEmpty),
]

export const findLocalized = <A>(
  byLocale: Readonly<Record<string, A>>,
  locale: string
): Option.Option<A> =>
  Array.findFirst(localeCandidates(locale), (candidate) =>
    Record.get(byLocale, candidate)
  )
