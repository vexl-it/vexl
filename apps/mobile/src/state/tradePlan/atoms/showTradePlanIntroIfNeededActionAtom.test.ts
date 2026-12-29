import {Effect} from 'effect'
import {createStore} from 'jotai'
import {
  showTradePlanIntroAtom,
  tradePlanEnabledAtom,
} from '../../../utils/preferences'
import {showTradePlanIntroIfNeededActionAtom} from './showTradePlanIntroIfNeededActionAtom'

const mockOpenDialog = jest.fn()

jest.mock('../../../utils/atomUtils/atomWithParsedMmkvStorage', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    atomWithParsedMmkvStorage: (_key: string, initial: unknown) =>
      Object.assign(atom(initial), {flushNow: jest.fn()}),
  }
})

jest.mock('../../../utils/localization/I18nProvider', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    translationAtom: atom({
      t: (key: string) => key,
      isEnglish: () => true,
    }),
  }
})

jest.mock('../../../components/GlobalDialog', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    globalDialogAtom: atom(
      null,
      (_get: unknown, _set: unknown, config: unknown) => mockOpenDialog(config)
    ),
  }
})

jest.mock('../../../components/TradePlanIntro/TradePlanIntroContent', () => ({
  TradePlanIntroContent: () => null,
}))

describe('showTradePlanIntroIfNeededActionAtom', () => {
  it('asks once and turns the feature on when accepted', async () => {
    const store = createStore()
    store.set(showTradePlanIntroAtom, true)
    store.set(tradePlanEnabledAtom, false)
    mockOpenDialog.mockReturnValue(Effect.succeed(true))

    const shown = await Effect.runPromise(
      store.set(showTradePlanIntroIfNeededActionAtom)
    )

    expect(shown).toBe(true)
    expect(store.get(tradePlanEnabledAtom)).toBe(true)

    store.set(tradePlanEnabledAtom, false)
    await Effect.runPromise(store.set(showTradePlanIntroIfNeededActionAtom))
    expect(mockOpenDialog).toHaveBeenCalledTimes(1)
    expect(mockOpenDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'tradePlan.intro.title',
        positiveButtonText: 'tradePlan.intro.turnOn',
        negativeButtonText: 'tradePlan.intro.notNow',
      })
    )
  })
})
