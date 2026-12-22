import {Effect, Fiber} from 'effect'
import {createStore, type PrimitiveAtom} from 'jotai'
import {withContactImportLock} from './withContactImportLock'

jest.mock('../../session', () => ({
  sessionDataOrDummyAtom: jest
    .requireActual('jotai')
    .atom({loginSessionId: 'first'}),
}))

const {sessionDataOrDummyAtom} = jest.requireMock<{
  sessionDataOrDummyAtom: PrimitiveAtom<{loginSessionId: string}>
}>('../../session')

it('drops queued work from a previous login and releases the lock on interruption', async () => {
  const store = createStore()
  const started = Effect.unsafeMakeLatch()
  const running = Effect.runFork(
    started.open.pipe(
      Effect.andThen(Effect.never),
      withContactImportLock(store.get, false)
    )
  )
  await Effect.runPromise(started.await)
  const upload = jest.fn(() => true)
  const submit = (): Promise<boolean> =>
    Effect.runPromise(
      Effect.sync(upload).pipe(withContactImportLock(store.get, false))
    )
  const queued = submit()
  store.set(sessionDataOrDummyAtom, {loginSessionId: 'second'})
  await Effect.runPromise(Fiber.interrupt(running))

  expect(await queued).toBe(false)
  expect(upload).not.toHaveBeenCalled()
  expect(await submit()).toBe(true)
  expect(upload).toHaveBeenCalledTimes(1)
})
