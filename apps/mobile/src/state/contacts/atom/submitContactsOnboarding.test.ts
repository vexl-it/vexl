/**
 * Regression tests for the onboarding contact import flow (fresh device) and
 * for removing contacts deleted from the phone on resume. Runs the REAL
 * pipeline - loadContactsFromDevice -> normalize -> plan -> import -> update
 * imported flags -> persist - with only device IO, network and UI mocked.
 */
import {Array, Effect} from 'effect'
import {createStore} from 'jotai'

jest.mock('react-native-mmkv')

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}))

jest.mock('expo-file-system', () => ({
  Paths: {document: '/mock/documents'},
  File: jest.fn().mockImplementation(() => ({exists: false, size: 0})),
}))

jest.mock('../../../utils/reportError', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('expo-contacts', () => ({
  getPermissionsAsync: jest.fn(async () => ({
    granted: true,
    canAskAgain: true,
    accessPrivileges: 'all',
  })),
  requestPermissionsAsync: jest.fn(async () => ({
    granted: true,
    canAskAgain: true,
    accessPrivileges: 'all',
  })),
}))

const mockDeviceContactsState = {
  count: 42,
  deleted: new Set<number>(),
  rewrittenNumbers: new Map<number, string>(),
}

jest.mock('../getDeviceContactsFromSystem', () => {
  const {Array: EffectArray} = jest.requireActual('effect')
  return {
    getDeviceContactsFromSystem: jest.fn(async () =>
      EffectArray.filter(
        globalThis.Array.from(
          {length: mockDeviceContactsState.count},
          (_: unknown, i: number) => ({
            id: `contact-${i}`,
            firstName: `First${i}`,
            lastName: `Last${i}`,
            name: `First${i} Last${i}`,
            phoneNumbers: [
              {
                label: 'mobile',
                number:
                  mockDeviceContactsState.rewrittenNumbers.get(i) ??
                  `+420601${String(100 + i).padStart(6, '0')}`,
              },
            ],
          })
        ),
        (_: unknown, i: number) => !mockDeviceContactsState.deleted.has(i)
      )
    ),
  }
})

jest.mock('../../../utils/localization/I18nProvider', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    __esModule: true,
    translationAtom: atom({t: (key: string) => key}),
    useTranslation: () => ({t: (key: string) => key}),
  }
})

jest.mock('../../../utils/localization/formatting', () => ({
  formatInteger: (n: number) => String(n),
}))

jest.mock('../../../utils/localization/formattingLocaleAtom', () => {
  const {atom} = jest.requireActual('jotai')
  return {formattingLocaleAtom: atom('en-US')}
})

jest.mock('../../../utils/toE164PhoneNumberWithDefaultCountryCode', () => {
  const {toE164PhoneNumber} = jest.requireActual(
    '@vexl-next/domain/src/general/E164PhoneNumber.brand'
  )
  return {
    __esModule: true,
    default: (number: string) => toE164PhoneNumber(number, 'CZ'),
  }
})

jest.mock('../../../utils/useCommonErrorMessages', () => ({
  toCommonErrorMessage: () => 'common error',
}))

// Flip to true to emulate real frame pacing (16ms) instead of resolving
// synchronously - lets other timers (MMKV idle flushes, concurrent effects)
// interleave with the pipeline the way they do on a device.
const mockFrameState = {realistic: false}

jest.mock('../../../utils/runAfterAnimationFrames', () => {
  const {Effect} = jest.requireActual('effect')
  const wait = async (): Promise<void> => {
    if (mockFrameState.realistic) {
      await new Promise((resolve) => setTimeout(resolve, 16))
    }
  }
  return {
    waitForNextAnimationFrameEffect: () => Effect.promise(wait),
    waitForNextAnimationFramePromise: wait,
    runAfterTwoAnimationFrames: (fn: () => void) => {
      void wait().then(fn)
    },
  }
})

jest.mock('../../../components/LoadingOverlayProvider', () => {
  const {atom} = jest.requireActual('jotai')
  return {loadingOverlayDisplayedAtom: atom(false)}
})

jest.mock('../../../components/UploadingOfferProgressModal/atoms', () => {
  const {atom} = jest.requireActual('jotai')
  const {Effect} = jest.requireActual('effect')
  return {
    offerProgressModalActionAtoms: {
      show: atom(null, () => {}),
      showStep: atom(null, () => {}),
      hide: atom(null, () => {}),
      hideDeffered: atom(null, () => Effect.void),
    },
    waitUntilProgressModalIsFullyHiddenActionAtom: atom(
      null,
      () => Effect.void
    ),
  }
})

const mockSubmitSteps: string[] = []

jest.mock(
  '../../connections/atom/updateAndReencryptAllConnectionsActionAtom',
  () => {
    const {atom} = jest.requireActual('jotai')
    const {Effect} = jest.requireActual('effect')
    return {
      updateAndReencryptAllConnectionsActionAtom: atom(null, () =>
        Effect.sync(() => {
          mockSubmitSteps.push('syncConnections')
        })
      ),
    }
  }
)

jest.mock('../../connections/atom/noteToConnectionsAtom', () => {
  const {atom} = jest.requireActual('jotai')
  const {Effect} = jest.requireActual('effect')
  return {
    noteRecordsToReencryptCountAtom: atom(0),
    updateAndReencryptAllNotesConnectionsActionAtom: atom(
      null,
      () => Effect.void
    ),
  }
})

jest.mock('../../connections/atom/offerToConnectionsAtom', () => {
  const {atom} = jest.requireActual('jotai')
  const {Effect} = jest.requireActual('effect')
  return {
    offersToReencryptCountAtom: atom(0),
    updateAndReencryptAllOffersConnectionsActionAtom: atom(
      null,
      () => Effect.void
    ),
  }
})

jest.mock(
  '../../connections/atom/reachNumberWithoutClubsConnectionsMmkvAtom',
  () => {
    const {atom} = jest.requireActual('jotai')
    return {
      updatePersistentDataAboutNumberOfImportedContactsActionAtom: atom(
        null,
        () => {
          mockSubmitSteps.push('persistImportedContactsCount')
        }
      ),
      persistentDataAboutReachAtom: atom(0),
    }
  }
)

jest.mock('../../marketplace/atoms/myOffers', () => {
  const {atom} = jest.requireActual('jotai')
  return {areThereAnyMyOffersAtom: atom(false)}
})

jest.mock('../../../utils/analytics', () => ({
  reportContactsImportedActionAtom: jest
    .requireActual('jotai')
    .atom(null, () => undefined),
}))

jest.mock('../../notes/atoms/notesState', () => {
  const {atom} = jest.requireActual('jotai')
  return {areThereAnyMyNotesAtom: atom(false)}
})

const mockImportContacts = jest.fn(
  (request: {contacts: readonly string[]; replace: boolean}) => {
    const {Effect} = jest.requireActual('effect')
    return Effect.succeed({
      imported: true,
      message: 'ok',
      phoneNumberHashesToServerToClientHash: request.contacts.map((hash) => ({
        hashedNumber: hash,
        serverToClientHash: `ServerToClientHash:${hash}`,
      })),
    })
  }
)

jest.mock('../../../api', () => {
  const {atom} = jest.requireActual('jotai')
  return {
    apiAtom: atom({
      contact: {
        importContacts: (request: {
          contacts: readonly string[]
          replace: boolean
        }) => mockImportContacts(request),
      },
    }),
  }
})

const mockShownNotifications: string[] = []

jest.mock('../../../utils/notifications/displayLocalNotification', () => ({
  displayLocalNotification: jest.fn(
    async ({content}: {content: {title: string}}) => {
      mockShownNotifications.push(content.title)
    }
  ),
}))

jest.mock('../../../utils/notifications/notificationChannels', () => ({
  getDefaultChannel: jest.fn(async () => 'default'),
}))

jest.mock('../../../components/NotificationsScreen/state', () => {
  const {atom} = jest.requireActual('jotai')
  return {addNotificationToCenterActionAtom: atom(null, () => {})}
})

// eslint-disable-next-line import/first
import {
  importedContactsCountAtom,
  numbersInPhoneAtLastSyncAtom,
  storedContactsAtom,
} from './contactsStore'
// eslint-disable-next-line import/first
import loadAndNormalizeContactsFromDeviceActionAtom from './loadAndNormalizeContactsFromDeviceActionAtom'
// eslint-disable-next-line import/first
import {removeContactsDeletedFromPhoneActionAtom} from './removeContactsDeletedFromPhoneActionAtom'
// eslint-disable-next-line import/first
import {submitContactsActionAtom} from './submitContactsActionAtom'

const onboardingSubmitParams = {
  normalizeAndImportAll: true,
  showOfferReencryptionDialog: false,
  showContactImportProgressDialog: true,
  manageLoadingOverlay: false,
} as const

describe('Onboarding contact import (fresh device)', () => {
  beforeEach(() => {
    // The MMKV mock is module-scoped - clear it so persisted state from one
    // test cannot leak into the next via the atom's on-mount re-decode.
    const {storage} = jest.requireActual('../../../utils/mmkv/effectMmkv')
    storage._storage.clearAll()
  })

  it('imports all device contacts, marks them imported and persists them', async () => {
    mockDeviceContactsState.count = 42
    const store = createStore()

    const result = await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )

    expect(result).toEqual('success')
    expect(store.get(storedContactsAtom).length).toEqual(42)
    expect(store.get(importedContactsCountAtom)).toEqual(42)

    // Flush deferred MMKV writes and verify the imported flags actually
    // persisted - in-memory state surviving is not enough, a restart must
    // not lose them.
    const {flushAllScheduledMmkvWrites} = jest.requireActual(
      '../../../utils/atomUtils/atomWithParsedMmkvStorage'
    )
    flushAllScheduledMmkvWrites()
    const {storage} = jest.requireActual('../../../utils/mmkv/effectMmkv')
    const persisted = storage._storage.getString('storedContacts')
    expect(persisted).toBeDefined()
    expect(
      JSON.parse(persisted).contacts.filter(
        (contact: {flags: {imported: boolean}}) => contact.flags.imported
      ).length
    ).toEqual(42)
  })

  it('imports with realistic frame timing, mounted atoms and a concurrent resume-task load', async () => {
    mockFrameState.realistic = true
    mockDeviceContactsState.count = 1500
    mockImportContacts.mockClear()

    const {getDefaultStore} = jest.requireActual('jotai')
    const store = getDefaultStore()

    // RootNavigation keeps importedContactsCountAtom mounted the whole time
    const unsub = store.sub(importedContactsCountAtom, () => {})

    const submitPromise = Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )

    // Granting the OS contacts permission flips app state inactive -> active,
    // which fires the resume in-app loading task that also loads contacts.
    await new Promise((resolve) => setTimeout(resolve, 30))
    const resumeTaskPromise = Effect.runPromise(
      store.set(loadAndNormalizeContactsFromDeviceActionAtom)
    )

    const result = await submitPromise
    await resumeTaskPromise
    unsub()

    expect(result).toEqual('success')
    expect(store.get(storedContactsAtom).length).toEqual(1500)
    expect(store.get(importedContactsCountAtom)).toEqual(1500)
    // Two chunks of CONTACT_IMPORT_BATCH_SIZE, both incremental
    expect(
      mockImportContacts.mock.calls.map(([request]) => ({
        replace: request.replace,
        count: request.contacts.length,
      }))
    ).toEqual([
      {replace: false, count: 1000},
      {replace: false, count: 500},
    ])
  })

  it('imports even when stored contact objects are replaced mid-normalization', async () => {
    mockFrameState.realistic = true
    mockDeviceContactsState.count = 800
    mockImportContacts.mockClear()

    const store = createStore()
    const submitPromise = Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )

    // react-native-mmkv v4 delivers change notifications asynchronously; the
    // storage atom used to re-decode the persisted blob in response,
    // replacing every stored contact object with an equal-content copy while
    // normalization was still running. Simulate that identity churn.
    for (let i = 0; i < 8; i++) {
      await new Promise((resolve) => setTimeout(resolve, 40))
      store.set(storedContactsAtom, (prev) =>
        prev.map((contact) => ({
          ...contact,
          info: {...contact.info},
          flags: {...contact.flags},
        }))
      )
    }

    const result = await submitPromise
    expect(result).toEqual('success')
    expect(store.get(importedContactsCountAtom)).toEqual(800)
  })

  it('persists the imported contacts count before syncing connections', async () => {
    mockFrameState.realistic = false
    mockDeviceContactsState.count = 3
    mockSubmitSteps.length = 0

    const store = createStore()
    await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )

    // The reach-drop guard in fetchConnectionsActionAtom reads the persisted
    // count. Updating it only after the sync made deselecting all contacts
    // look like a server failure, so offers were never re-encrypted.
    expect(mockSubmitSteps).toEqual([
      'persistImportedContactsCount',
      'syncConnections',
    ])
  })

  it('reports noContactsSelected without calling the server when the device returns no contacts', async () => {
    mockFrameState.realistic = false
    mockDeviceContactsState.count = 0
    mockImportContacts.mockClear()

    const store = createStore()
    const result = await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )

    // This outcome MUST be surfaced by the onboarding screen (see
    // showNoContactsFoundExplanationActionAtom) - it is what a user with iOS
    // limited contacts access and no selected contacts gets after granting
    // the permission.
    expect(result).toEqual('noContactsSelected')
    expect(store.get(importedContactsCountAtom)).toEqual(0)
    expect(mockImportContacts).not.toHaveBeenCalled()
  })
})

describe('Removing contacts deleted from the phone on resume', () => {
  const resume = async (
    store: ReturnType<typeof createStore>
  ): Promise<void> => {
    await Effect.runPromise(
      store.set(loadAndNormalizeContactsFromDeviceActionAtom)
    )
    await Effect.runPromise(store.set(removeContactsDeletedFromPhoneActionAtom))
  }

  const importAllContacts = async (): Promise<
    ReturnType<typeof createStore>
  > => {
    const store = createStore()
    await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )
    mockImportContacts.mockClear()
    return store
  }

  const replaceCalls = (): Array<{replace: boolean; count: number}> =>
    Array.map(mockImportContacts.mock.calls, ([request]) => ({
      replace: request.replace,
      count: request.contacts.length,
    }))

  beforeEach(() => {
    const {storage} = jest.requireActual('../../../utils/mmkv/effectMmkv')
    storage._storage.clearAll()
    mockFrameState.realistic = false
    mockDeviceContactsState.count = 20
    mockDeviceContactsState.deleted = new Set()
    mockDeviceContactsState.rewrittenNumbers = new Map()
    mockShownNotifications.length = 0
  })

  it('only records numbers on the first sync, then removes a contact deleted from the phone', async () => {
    const store = await importAllContacts()

    // Deleted before the first sync after updating - never seen, never removed
    mockDeviceContactsState.deleted = new Set([0])
    await resume(store)
    expect(mockImportContacts).not.toHaveBeenCalled()
    expect(store.get(importedContactsCountAtom)).toEqual(20)
    expect(store.get(numbersInPhoneAtLastSyncAtom)).toHaveLength(19)

    mockDeviceContactsState.deleted = new Set([0, 1])
    await resume(store)
    expect(replaceCalls()).toEqual([{replace: true, count: 19}])
    expect(store.get(importedContactsCountAtom)).toEqual(19)
    expect(
      Array.some(
        store.get(storedContactsAtom),
        (contact) => contact.info.rawNumber === '+420601000101'
      )
    ).toBe(false)
    expect(mockShownNotifications).toEqual([
      'notifications.CONTACTS_REMOVED_FROM_PHONE.title',
    ])
  })

  it('keeps the contact when the update fails and removes it on the next resume', async () => {
    const store = await importAllContacts()
    await resume(store)

    mockDeviceContactsState.deleted = new Set([0])
    mockImportContacts.mockImplementationOnce(() =>
      Effect.fail(new Error('offline'))
    )
    await resume(store)
    expect(store.get(importedContactsCountAtom)).toEqual(20)
    expect(mockShownNotifications).toEqual([])

    await resume(store)
    expect(store.get(importedContactsCountAtom)).toEqual(19)
    expect(mockShownNotifications).toHaveLength(1)
  })

  it('removes a contact whose number got an extension before it was deleted', async () => {
    const store = await importAllContacts()
    await resume(store)

    mockDeviceContactsState.rewrittenNumbers = new Map([
      [0, '+420601000100 kl. 12'],
    ])
    await resume(store)
    expect(mockImportContacts).not.toHaveBeenCalled()

    mockDeviceContactsState.deleted = new Set([0])
    await resume(store)
    expect(replaceCalls()).toEqual([{replace: true, count: 19}])
    expect(store.get(importedContactsCountAtom)).toEqual(19)
  })

  it('removes nothing when most of the address book is missing from a read', async () => {
    const store = await importAllContacts()
    await resume(store)

    mockDeviceContactsState.deleted = new Set([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ])
    await resume(store)
    expect(mockImportContacts).not.toHaveBeenCalled()
    expect(store.get(importedContactsCountAtom)).toEqual(20)
  })

  it('removes contacts deleted after a large deletion was skipped', async () => {
    const store = await importAllContacts()
    await resume(store)

    const largeDeletion = Array.makeBy(11, (i) => i)
    mockDeviceContactsState.deleted = new Set(largeDeletion)
    await resume(store)
    expect(mockImportContacts).not.toHaveBeenCalled()
    expect(store.get(numbersInPhoneAtLastSyncAtom)).toHaveLength(9)

    mockDeviceContactsState.deleted = new Set([...largeDeletion, 11])
    await resume(store)
    expect(replaceCalls()).toEqual([{replace: true, count: 19}])
    expect(store.get(importedContactsCountAtom)).toEqual(19)
  })

  it('removes contacts deleted after removing more than half of them was skipped', async () => {
    mockDeviceContactsState.count = 8
    const store = await importAllContacts()
    await resume(store)

    const largeDeletion = Array.makeBy(5, (i) => i)
    mockDeviceContactsState.deleted = new Set(largeDeletion)
    await resume(store)
    expect(mockImportContacts).not.toHaveBeenCalled()

    mockDeviceContactsState.deleted = new Set([...largeDeletion, 5])
    await resume(store)
    expect(replaceCalls()).toEqual([{replace: true, count: 7}])
  })

  it('remembers numbers again once a full read follows an incomplete one', async () => {
    const store = await importAllContacts()
    await resume(store)

    mockDeviceContactsState.deleted = new Set(Array.makeBy(15, (i) => i))
    await resume(store)
    mockDeviceContactsState.deleted = new Set()
    await resume(store)
    expect(store.get(numbersInPhoneAtLastSyncAtom)).toHaveLength(20)
    expect(mockImportContacts).not.toHaveBeenCalled()

    mockDeviceContactsState.deleted = new Set([0])
    await resume(store)
    expect(replaceCalls()).toEqual([{replace: true, count: 19}])
  })
})
