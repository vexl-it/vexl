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
  beforeEach(() => {
    mockOpenDialog.mockReset()
  })

  it('shows the dialog, marks intro seen, and enables trade plan when accepted', async () => {
    const store = createStore()
    store.set(showTradePlanIntroAtom, true)
    store.set(tradePlanEnabledAtom, false)
    mockOpenDialog.mockReturnValue(Effect.succeed(true))

    const shown = await Effect.runPromise(
      store.set(showTradePlanIntroIfNeededActionAtom)
    )

    expect(shown).toBe(true)
    expect(store.get(showTradePlanIntroAtom)).toBe(false)
    expect(store.get(tradePlanEnabledAtom)).toBe(true)
    expect(mockOpenDialog).toHaveBeenCalledTimes(1)
    expect(mockOpenDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'tradePlan.intro.title',
        positiveButtonText: 'tradePlan.intro.turnOn',
        negativeButtonText: 'tradePlan.intro.notNow',
      })
    )
  })

  it('keeps trade plan disabled when declined', async () => {
    const store = createStore()
    store.set(showTradePlanIntroAtom, true)
    store.set(tradePlanEnabledAtom, false)
    mockOpenDialog.mockReturnValue(Effect.succeed(false))

    const shown = await Effect.runPromise(
      store.set(showTradePlanIntroIfNeededActionAtom)
    )

    expect(shown).toBe(true)
    expect(store.get(showTradePlanIntroAtom)).toBe(false)
    expect(store.get(tradePlanEnabledAtom)).toBe(false)
  })

  it('does nothing when the intro has already been shown', async () => {
    const store = createStore()
    store.set(showTradePlanIntroAtom, false)
    store.set(tradePlanEnabledAtom, false)

    const shown = await Effect.runPromise(
      store.set(showTradePlanIntroIfNeededActionAtom)
    )

    expect(shown).toBe(false)
    expect(mockOpenDialog).not.toHaveBeenCalled()
    expect(store.get(tradePlanEnabledAtom)).toBe(false)
  })

  it('does nothing when trade plan is already enabled', async () => {
    const store = createStore()
    store.set(showTradePlanIntroAtom, true)
    store.set(tradePlanEnabledAtom, true)

    const shown = await Effect.runPromise(
      store.set(showTradePlanIntroIfNeededActionAtom)
    )

    expect(shown).toBe(false)
    expect(mockOpenDialog).not.toHaveBeenCalled()
    expect(store.get(showTradePlanIntroAtom)).toBe(true)
    expect(store.get(tradePlanEnabledAtom)).toBe(true)
  })
})
