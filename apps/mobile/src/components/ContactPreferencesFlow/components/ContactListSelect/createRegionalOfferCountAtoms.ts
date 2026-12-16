import {Effect} from 'effect'
import {atom, type Atom, type WritableAtom} from 'jotai'
import {apiAtom} from '../../../../api'

export function createRegionalOfferCountAtoms(): {
  readonly regionalOfferCountAtom: Atom<number>
  readonly loadRegionalOfferCountActionAtom: WritableAtom<
    null,
    [],
    Effect.Effect<void>
  >
} {
  const regionalOfferCountAtom = atom(0)
  const loadRegionalOfferCountActionAtom = atom(null, (get, set) =>
    get(apiAtom)
      .offer.getRegionalOfferCount()
      .pipe(
        Effect.timeout('5 seconds'),
        Effect.tap(({count}) =>
          Effect.sync(() => {
            set(regionalOfferCountAtom, count)
          })
        ),
        Effect.ignore
      )
  )
  return {regionalOfferCountAtom, loadRegionalOfferCountActionAtom}
}
