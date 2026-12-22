import {Effect} from 'effect'
import {atom, type Getter} from 'jotai'
import {sessionDataOrDummyAtom} from '../../session'

const contactImportSemaphoreAtom = atom(() => Effect.unsafeMakeSemaphore(1))

export function withContactImportLock<const Fallback>(
  get: Getter,
  onSessionChange: Fallback
): <A, E>(update: Effect.Effect<A, E>) => Effect.Effect<A | Fallback, E> {
  const sessionId = get(sessionDataOrDummyAtom).loginSessionId
  const semaphore = get(contactImportSemaphoreAtom)
  return <A, E>(update: Effect.Effect<A, E>) =>
    Effect.suspend<A | Fallback, E, never>(() =>
      get(sessionDataOrDummyAtom).loginSessionId === sessionId
        ? update
        : Effect.succeed(onSessionChange)
    ).pipe(semaphore.withPermits(1))
}
