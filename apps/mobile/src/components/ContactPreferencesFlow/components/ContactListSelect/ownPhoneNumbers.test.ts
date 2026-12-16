import {createInjector} from 'bunshi'
import {Array, Effect, Schema} from 'effect'
import {createStore} from 'jotai'
import {
  needsFullContactsReplaceAfterContactEditAtom,
  normalizedContactsAtom,
  storedContactsAtom,
} from '../../../../state/contacts/atom/contactsStore'
import {newPhoneContactsToReviewRawNumbersAtom} from '../../../../state/contacts/atom/contactsWithoutOwnNumbersAtom'
import {StoredContact} from '../../../../state/contacts/domain'
import {contactsToVcardString} from '../../../../utils/vCard'
import {toastNotificationAtom} from '../../../ToastNotification/atom'
import {contactSelectMolecule} from './atom'

jest.mock('bunshi/dist/react', () => jest.requireActual('bunshi'), {
  virtual: true,
})
jest.mock('expo-contacts', () => ({}))
jest.mock('../../../../api', () => ({}))
jest.mock('../../../../state/connections/atom/connectionStateAtom', () => ({}))
jest.mock(
  '../../../../state/contacts/atom/addContactToPhoneWithUIFeedbackAtom',
  () => ({})
)
jest.mock(
  '../../../../state/contacts/atom/loadAndNormalizeContactsFromDeviceActionAtom',
  () => ({})
)
jest.mock('./createSubmitSelectedContactsAtom', () => ({
  createSubmitSelectedContactsAtom: jest.fn(),
}))
jest.mock('../../../../state/marketplace/atoms/myOffers', () => ({}))
jest.mock('../../../ErrorAlert', () => ({}))
jest.mock('./components/showContactExistsDialogAtom', () => ({}))
jest.mock('../../../../utils/atomUtils/atomWithParsedMmkvStorage', () => ({
  atomWithParsedMmkvStorage: (_key: string, initial: unknown) =>
    jest.requireActual('jotai').atom(initial),
}))
jest.mock('../../../../state/session/userDataAtoms', () => ({
  userPhoneNumbersAtom: jest
    .requireActual('jotai')
    .atom(['+420601111111', '+420601222222']),
  regionCodeAtom: jest.requireActual('jotai').atom('CZ'),
}))
jest.mock('../../../../state/contacts/utils', () => ({
  hashPhoneNumberE: () =>
    jest.requireActual('effect').Effect.succeed('fixture'),
}))
jest.mock('../../../../utils/runAfterAnimationFrames', () => ({
  waitForNextAnimationFrameEffect: () =>
    jest.requireActual('effect').Effect.void,
}))
jest.mock('../../../../utils/localization/I18nProvider', () => ({
  translationAtom: jest.requireActual('jotai').atom({
    t: (key: string, values?: {count: number}) =>
      values ? key + '-' + values.count : key,
  }),
}))
jest.mock('../../../ToastNotification/atom', () => ({
  toastNotificationAtom: jest.requireActual('jotai').atom(''),
}))
const mockDialog = jest.fn()
jest.mock('../../../GlobalDialog', () => ({
  globalDialogAtom: jest
    .requireActual('jotai')
    .atom(null, (_get: unknown, _set: unknown, dialog: unknown) => {
      mockDialog(dialog)
      return jest.requireActual('effect').Effect.succeed(true)
    }),
}))
let mockVcard = ''
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: async () => ({canceled: false, assets: [{uri: 'fixture'}]}),
}))
jest.mock('expo-file-system', () => ({
  File: jest.fn(() => ({
    size: 100,
    text: async () => mockVcard,
    info: () => ({exists: false}),
  })),
}))

const main = '+420 601 111 111'
const extra = '601222222'
const friend = '+420601333333'
const importedFriend = Schema.decodeUnknownSync(StoredContact)({
  info: {name: 'Friend', rawNumber: friend, numberToDisplay: friend},
  computedValues: {normalizedNumber: friend, hash: 'fixture'},
  flags: {
    seen: true,
    imported: true,
    importedManually: true,
    invalidNumber: 'valid',
  },
})
const selection = createInjector().get(contactSelectMolecule)

beforeEach(() => {
  mockDialog.mockClear()
})

it.each([main, extra])(
  'rejects own number %# before a manual save',
  async (phoneNumber) => {
    const store = createStore()
    const saved = await Effect.runPromise(
      store.set(selection.addNewContactActionAtom, {
        contactName: 'Test',
        phoneNumber,
        saveToPhone: true,
      })
    )
    expect(saved).toBe(false)
    expect(store.get(storedContactsAtom)).toEqual([])
    expect(mockDialog).not.toHaveBeenCalled()
  }
)

it.each([main, extra])(
  'preserves the imported contact when editing it to own number %#',
  async (phoneNumber) => {
    const store = createStore()
    store.set(storedContactsAtom, [importedFriend])
    const contact = Array.unsafeGet(store.get(normalizedContactsAtom), 0)
    const saved = await Effect.runPromise(
      store.set(selection.updateContactActionAtom, {
        contact,
        contactName: 'Changed',
        phoneNumber,
      })
    )
    expect(saved).toBe(false)
    expect(store.get(storedContactsAtom)).toEqual([importedFriend])
    expect(store.get(selection.selectedNumbersAtom)).toEqual(new Set([friend]))
    expect(store.get(needsFullContactsReplaceAfterContactEditAtom)).toBe(false)
    expect(mockDialog).not.toHaveBeenCalled()
  }
)

it('allows a different number to be added and selected', async () => {
  const store = createStore()
  const saved = await Effect.runPromise(
    store.set(selection.addNewContactActionAtom, {
      contactName: 'Friend',
      phoneNumber: friend,
      saveToPhone: false,
    })
  )
  expect(saved).toBe(true)
  expect(store.get(selection.selectedNumbersAtom)).toEqual(new Set([friend]))
  expect(store.get(selection.allContactsToDisplayCountAtom)).toBe(1)
})

it('skips own numbers before confirming and counting a vCard import', async () => {
  const store = createStore()
  mockVcard = contactsToVcardString([
    {name: 'Main', phoneNumber: main},
    {name: 'Extra', phoneNumber: extra},
    {name: 'Friend', phoneNumber: friend},
  ])
  expect(
    await Effect.runPromise(
      store.set(selection.importVexlOnlyContactsActionAtom)
    )
  ).toBe(true)
  expect(mockDialog).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'contactPreferences.importVcf.confirmTitle-1',
      subtitle: 'contactPreferences.importVcf.confirmDescriptionSkipped-2',
    })
  )
  expect(store.get(storedContactsAtom)).toHaveLength(1)
  expect(store.get(newPhoneContactsToReviewRawNumbersAtom)).toEqual([friend])
  expect(store.get(toastNotificationAtom)).toBe(
    'contactPreferences.importVcf.success-1'
  )
})

it('has nothing to import when the vCard only contains own numbers', async () => {
  const store = createStore()
  mockVcard = contactsToVcardString([
    {name: 'Main', phoneNumber: main},
    {name: 'Extra', phoneNumber: extra},
  ])
  expect(
    await Effect.runPromise(
      store.set(selection.importVexlOnlyContactsActionAtom)
    )
  ).toBe(false)
  expect(mockDialog).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'contactPreferences.importVcf.nothingNewTitle',
    })
  )
  expect(store.get(storedContactsAtom)).toEqual([])
  expect(store.get(toastNotificationAtom)).toBe('')
})

it('skips the success toast if the last eligible number syncs during confirmation', async () => {
  const store = createStore()
  mockVcard = contactsToVcardString([
    {name: 'Main', phoneNumber: main},
    {name: 'Friend', phoneNumber: friend},
  ])
  mockDialog.mockImplementationOnce(() => {
    store.set(storedContactsAtom, [importedFriend])
  })
  expect(
    await Effect.runPromise(
      store.set(selection.importVexlOnlyContactsActionAtom)
    )
  ).toBe(false)
  expect(store.get(storedContactsAtom)).toEqual([importedFriend])
  expect(store.get(toastNotificationAtom)).toBe('')
})
