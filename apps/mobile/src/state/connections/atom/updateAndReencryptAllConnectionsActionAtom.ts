import {Effect, Option, pipe} from 'effect'
import {atom, type ExtractAtomArgs} from 'jotai'
import {fetchConnectionsActionAtom} from './connectionStateAtom'
import {updateAndReencryptAllNotesConnectionsActionAtom} from './noteToConnectionsAtom'
import {updateAndReencryptAllOffersConnectionsActionAtom} from './offerToConnectionsAtom'

type OffersParams = ExtractAtomArgs<
  typeof updateAndReencryptAllOffersConnectionsActionAtom
>[0]
type NotesParams = ExtractAtomArgs<
  typeof updateAndReencryptAllNotesConnectionsActionAtom
>[0]

// Offers and notes keep separate baselines and locks but share one fetch.
export const updateAndReencryptAllConnectionsActionAtom = atom(
  null,
  (
    get,
    set,
    {
      isInBackground,
      onOfferProgress,
      onNoteProgress,
      acceptEmptyGraph,
      onConnectionsRefresh,
    }: {
      isInBackground?: boolean
      onOfferProgress?: OffersParams['onProgres']
      onNoteProgress?: NotesParams['onProgres']
      acceptEmptyGraph?: boolean
      onConnectionsRefresh?: (succeeded: boolean) => void
    }
  ): Effect.Effect<void> =>
    Effect.gen(function* () {
      const fetchedConnections = yield* pipe(
        set(fetchConnectionsActionAtom, {acceptEmptyGraph}),
        Effect.option
      )
      yield* set(updateAndReencryptAllOffersConnectionsActionAtom, {
        isInBackground,
        onProgres: onOfferProgress,
        fetchedConnections,
      })
      yield* set(updateAndReencryptAllNotesConnectionsActionAtom, {
        isInBackground,
        onProgres: onNoteProgress,
        fetchedConnections,
      })
      onConnectionsRefresh?.(Option.isSome(fetchedConnections))
    })
)
