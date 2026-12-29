import {atom} from 'jotai'
import {
  clearUpdatesToBeSentActionAtom,
  updatesToBeSentAtom,
} from '../../tradeChecklist/atoms/updatesToBeSentAtom'
import {EMPTY_DRAFT, type Draft} from '../draft'
import {type TermKey} from '../plan'

/** The part of my plan I put together by tapping. */
export const tappedDraftAtom = atom<Draft>(EMPTY_DRAFT)

export const openPadAtom = atom<TermKey | undefined>(undefined)

export const clearTradePlanDraftActionAtom = atom(null, (_get, set) => {
  set(tappedDraftAtom, EMPTY_DRAFT)
  set(openPadAtom, undefined)
})

/** The map and the calculator stage an update, here it becomes part of my plan. */
export const moveStagedUpdatesToDraftActionAtom = atom(null, (get, set) => {
  const {location, amount} = get(updatesToBeSentAtom)
  set(tappedDraftAtom, (draft) => ({
    ...draft,
    ...(location ? {where: location.data} : {}),
    ...(amount ? {amount} : {}),
  }))
  set(openPadAtom, undefined)
  set(clearUpdatesToBeSentActionAtom)
})
