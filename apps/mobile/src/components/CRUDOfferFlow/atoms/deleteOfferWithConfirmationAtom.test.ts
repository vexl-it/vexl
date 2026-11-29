import {OfferId} from '@vexl-next/domain/src/general/offers'
import {Effect, Schema} from 'effect'
import {
  atom,
  createStore,
  type ExtractAtomValue,
  type PrimitiveAtom,
} from 'jotai'
import {showErrorAlert} from '../../ErrorAlert'
import {globalChoiceDialogAtom} from '../../GlobalDialog'
import {loadingOverlayDisplayedAtom} from '../../LoadingOverlayProvider'
import {createDeleteOfferWithConfirmationAtom} from './deleteOfferWithConfirmationAtom'

const mockDelete = jest.fn<Effect.Effect<void, Error>, [{adminIds: string[]}]>()

jest.mock('../../../state/marketplace/atoms/deleteOffersActionAtom', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    deleteOffersActionAtom: atom(
      null,
      (_get: unknown, _set: unknown, params: {adminIds: string[]}) =>
        mockDelete(params)
    ),
  }
})
jest.mock('../../../state/marketplace/atoms/offersState', () => ({
  singleOfferAtom: () =>
    jest.requireActual('jotai').atom({ownershipInfo: {adminId: 'admin'}}),
}))
jest.mock('../../../utils/localization/I18nProvider', () => ({
  translationAtom: jest.requireActual('jotai').atom({t: (key: string) => key}),
}))
jest.mock('../../../utils/useCommonErrorMessages', () => ({
  toCommonErrorMessage: () => undefined,
}))
jest.mock('../../ErrorAlert', () => ({showErrorAlert: jest.fn()}))
jest.mock('../../LoadingOverlayProvider', () => ({
  loadingOverlayDisplayedAtom: jest.requireActual('jotai').atom(false),
}))
jest.mock('../../GlobalDialog', () => {
  const {createChoiceDialogAtom, createDialogAtom} = jest.requireActual(
    '@vexl-next/ui/src/components/dialogAtoms'
  )
  const globalChoiceDialogAtom = createChoiceDialogAtom()
  return {
    globalChoiceDialogAtom,
    globalDialogAtom: createDialogAtom(globalChoiceDialogAtom),
  }
})

function openDeleteDialog(
  active: boolean,
  hasUnsavedChanges = false
): {
  store: ReturnType<typeof createStore>
  result: Promise<'paused' | 'deleted' | undefined>
  dialog: NonNullable<ExtractAtomValue<typeof globalChoiceDialogAtom>>
  pause: jest.Mock
  offerActiveAtom: PrimitiveAtom<boolean>
} {
  const store = createStore()
  const offerActiveAtom = atom(active)
  const pause = jest.fn(() => Effect.succeed(true))
  const action = createDeleteOfferWithConfirmationAtom({
    editedOfferIdAtom: atom(Schema.decodeSync(OfferId)('offer')),
    offerActiveAtom,
    hasUnsavedChangesAtom: atom(hasUnsavedChanges),
    toggleOfferActiveAtom: atom(null, pause),
  })
  const result = Effect.runPromise(store.set(action))
  const dialog = store.get(globalChoiceDialogAtom)
  if (!dialog) throw new Error('Expected a confirmation dialog')
  return {store, result, dialog, pause, offerActiveAtom}
}

beforeEach(() => {
  jest.clearAllMocks()
  mockDelete.mockReturnValue(Effect.void)
})

it('pauses an active offer after a single confirmation', async () => {
  const {result, dialog, pause} = openDeleteDialog(true)
  expect(dialog).toMatchObject({
    title: 'editOffer.suggestPauseTitle',
    positiveButtonText: 'editOffer.pauseOffer',
    negativeButtonText: 'editOffer.deleteAnyway',
    negativeButtonVariant: 'destructive',
    dismissLabel: 'common.close',
  })
  dialog.closeWithResult('positive')
  dialog.resolveAfterHidden()
  await expect(result).resolves.toBe('paused')
  expect(pause).toHaveBeenCalledTimes(1)
  expect(mockDelete).not.toHaveBeenCalled()
})

it.each([true, false])(
  'dismisses without taking action (active = %s)',
  async (active) => {
    const {result, dialog, pause} = openDeleteDialog(active)
    dialog.closeWithResult('dismissed')
    dialog.closeWithResult('negative')
    dialog.resolveAfterHidden()
    await expect(result).resolves.toBeUndefined()
    expect(pause).not.toHaveBeenCalled()
    expect(mockDelete).not.toHaveBeenCalled()
  }
)

it.each([true, false])(
  'deletes only after explicit consent (active = %s)',
  async (active) => {
    const {result, dialog, pause, store} = openDeleteDialog(active)
    mockDelete.mockImplementation(() => {
      expect(store.get(loadingOverlayDisplayedAtom)).toBe(true)
      return Effect.void
    })
    if (!active) expect(dialog.positiveButtonText).toBe('common.yesDelete')
    dialog.closeWithResult(active ? 'negative' : 'positive')
    dialog.resolveAfterHidden()
    await expect(result).resolves.toBe('deleted')
    expect(pause).not.toHaveBeenCalled()
    expect(mockDelete).toHaveBeenCalledTimes(1)
    expect(mockDelete).toHaveBeenCalledWith({adminIds: ['admin']})
    expect(store.get(loadingOverlayDisplayedAtom)).toBe(false)
  }
)

it('does not suggest pausing over unpublished edits', () => {
  const {dialog} = openDeleteDialog(true, true)
  expect(dialog.title).toBe('editOffer.deleteOffer')
})

it('does not resume an offer paused while the dialog was open', async () => {
  const {result, dialog, pause, store, offerActiveAtom} = openDeleteDialog(true)
  store.set(offerActiveAtom, false)
  dialog.closeWithResult('positive')
  dialog.resolveAfterHidden()
  await expect(result).resolves.toBeUndefined()
  expect(pause).not.toHaveBeenCalled()
  expect(mockDelete).not.toHaveBeenCalled()
})

it('clears the overlay and reports a failed deletion', async () => {
  const error = new Error('Failed to delete')
  mockDelete.mockReturnValue(Effect.fail(error))
  const {result, dialog, store} = openDeleteDialog(true)
  dialog.closeWithResult('negative')
  dialog.resolveAfterHidden()
  await expect(result).resolves.toBeUndefined()
  expect(store.get(loadingOverlayDisplayedAtom)).toBe(false)
  expect(showErrorAlert).toHaveBeenCalledWith({
    title: 'editOffer.errorDeletingOffer',
    error,
  })
})
