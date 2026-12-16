import {Effect} from 'effect'
import {createStore} from 'jotai'
import {createRegionalOfferCountAtoms} from './createRegionalOfferCountAtoms'

const mockGetRegionalOfferCount = jest.fn()

jest.mock('../../../../api', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    apiAtom: atom({
      offer: {getRegionalOfferCount: () => mockGetRegionalOfferCount()},
    }),
  }
})

it('loads the count and keeps the last one when the request fails', async () => {
  const store = createStore()
  const {regionalOfferCountAtom, loadRegionalOfferCountActionAtom} =
    createRegionalOfferCountAtoms()
  const load = async (): Promise<void> => {
    await Effect.runPromise(store.set(loadRegionalOfferCountActionAtom))
  }

  mockGetRegionalOfferCount.mockReturnValue(Effect.fail('offline'))
  await load()
  expect(store.get(regionalOfferCountAtom)).toBe(0)

  mockGetRegionalOfferCount.mockReturnValue(Effect.succeed({count: 120}))
  await load()
  expect(store.get(regionalOfferCountAtom)).toBe(120)

  mockGetRegionalOfferCount.mockReturnValue(Effect.fail('offline'))
  await load()
  expect(store.get(regionalOfferCountAtom)).toBe(120)
})
