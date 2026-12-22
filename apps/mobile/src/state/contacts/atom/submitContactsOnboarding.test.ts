/**
 * Regression tests for contact imports on fresh and upgraded devices and
 * for removing contacts deleted from the phone on resume. Runs the real
 * pipeline with only device IO, network and UI mocked.
 */
import {ImportContactsQuotaReachedError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {Array, Effect, Option} from 'effect'
import {createStore, type ExtractAtomArgs} from 'jotai'
import {type ShownData} from '../../../components/UploadingOfferProgressModal/atoms'

jest.mock('react-native-mmkv')
let mockOwnNumbers: readonly string[] = []
jest.mock('../../session/userDataAtoms', () => {
  const {atom} = jest.requireActual('jotai')
  return {userPhoneNumbersAtom: atom(() => mockOwnNumbers)}
})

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
  const t = (
    key: string,
    params?: {count?: number; imported?: string}
  ): string => {
    if (params?.count === undefined) return key
    return params.imported === undefined
      ? `${key}:${params.count}`
      : `${key}:${params.imported}/${params.count}`
  }
  return {
    __esModule: true,
    translationAtom: atom({t}),
    useTranslation: () => ({t}),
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

type ProgressStep = Omit<ShownData, 'mode'>
const mockAddingContactsSteps: ProgressStep[] = []
const mockShownTitles: string[] = []

jest.mock('../../../components/UploadingOfferProgressModal/atoms', () => {
  const {atom} = jest.requireActual('jotai')
  const {Effect} = jest.requireActual('effect')
  return {
    offerProgressModalActionAtoms: {
      show: atom(null, (_get: unknown, _set: unknown, data: ProgressStep) => {
        mockShownTitles.push(data.title)
        if (data.title === 'contacts.importProgress.titleAddingContacts') {
          mockAddingContactsSteps.push(data)
        }
      }),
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

const successfulImport = (request: {
  contacts: readonly string[]
  replace: boolean
}): Effect.Effect<unknown, Error> => {
  return Effect.succeed({
    imported: true,
    message: 'ok',
    phoneNumberHashesToServerToClientHash: Array.map(
      request.contacts,
      (hash) => ({
        hashedNumber: hash,
        serverToClientHash: `ServerToClientHash:${hash}`,
      })
    ),
  })
}

const mockImportContacts = jest.fn(successfulImport)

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
  importedContactsAtom,
  importedContactsCountAtom,
  lastFullContactsReplaceUnconfirmedAtom,
  needsFullContactsReplaceAfterContactEditAtom,
  normalizedContactsAtom,
  numbersInPhoneAtLastSyncAtom,
  storedContactsAtom,
} from './contactsStore'
// eslint-disable-next-line import/first
import loadAndNormalizeContactsFromDeviceActionAtom from './loadAndNormalizeContactsFromDeviceActionAtom'
// eslint-disable-next-line import/first
import {removeContactsDeletedFromPhoneActionAtom} from './removeContactsDeletedFromPhoneActionAtom'
// eslint-disable-next-line import/first
import {
  submitContactsActionAtom,
  type SubmitContactsResult,
} from './submitContactsActionAtom'

const onboardingSubmitParams = {
  normalizeAndImportAll: true,
  showOfferReencryptionDialog: false,
  showContactImportProgressDialog: true,
  manageLoadingOverlay: false,
} as const

describe('Contact import', () => {
  beforeEach(() => {
    mockOwnNumbers = []
    mockAddingContactsSteps.length = 0
    // The MMKV mock is module-scoped - clear it so persisted state from one
    // test cannot leak into the next via the atom's on-mount re-decode.
    const {storage} = jest.requireActual('../../../utils/mmkv/effectMmkv')
    storage._storage.clearAll()
  })

  async function loadLegacyContacts(
    count: number
  ): Promise<ReturnType<typeof createStore>> {
    mockOwnNumbers = ['+420601000100', '+420601000101']
    mockDeviceContactsState.count = count + mockOwnNumbers.length
    const store = createStore()
    await Effect.runPromise(
      store.set(loadAndNormalizeContactsFromDeviceActionAtom)
    )
    // Older clients marked the entire batch imported, including own numbers.
    store.set(storedContactsAtom, (contacts) =>
      Array.map(contacts, (contact) => ({
        ...contact,
        flags: {...contact.flags, imported: true},
      }))
    )
    mockImportContacts.mockClear()
    return store
  }

  it.each([999, 1000, 1001, 1101])(
    'clears legacy own-number flags without re-uploading %i unchanged contacts',
    async (count) => {
      const store = await loadLegacyContacts(count)
      const selected = Array.filter(
        Array.map(
          store.get(normalizedContactsAtom),
          (contact) => contact.computedValues.normalizedNumber
        ),
        (number) => !mockOwnNumbers.includes(number)
      )
      const result = await Effect.runPromise(
        store.set(submitContactsActionAtom, {
          normalizeAndImportAll: false,
          numbersToImport: selected,
          showOfferReencryptionDialog: false,
        })
      )

      expect(result).toBe('success')
      expect(mockImportContacts).not.toHaveBeenCalled()
      expect(store.get(storedContactsAtom)).toHaveLength(
        count + mockOwnNumbers.length
      )
      expect(selected).toHaveLength(count)
      expect(
        Array.map(
          store.get(importedContactsAtom),
          (contact) => contact.computedValues.normalizedNumber
        )
      ).toEqual(selected)
    }
  )

  it('uploads only the new contact when importing all with legacy own-number flags', async () => {
    const store = await loadLegacyContacts(1)
    mockDeviceContactsState.count++
    const result = await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )
    const added = store.get(normalizedContactsAtom).at(-1)
    expect(result).toBe('success')
    expect(mockImportContacts).toHaveBeenCalledTimes(1)
    expect(mockImportContacts).toHaveBeenCalledWith({
      contacts: [added?.computedValues.hash],
      replace: false,
    })
    expect(store.get(importedContactsCountAtom)).toBe(2)
  })

  it('still replaces the contact list when a real contact is removed', async () => {
    const store = await loadLegacyContacts(1)
    const result = await Effect.runPromise(
      store.set(submitContactsActionAtom, {
        normalizeAndImportAll: false,
        numbersToImport: [],
        showOfferReencryptionDialog: false,
      })
    )
    expect(result).toBe('success')
    expect(mockImportContacts).toHaveBeenCalledTimes(1)
    expect(mockImportContacts).toHaveBeenCalledWith({
      contacts: [],
      replace: true,
    })
    expect(store.get(importedContactsCountAtom)).toBe(0)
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
    expect(mockAddingContactsSteps).toEqual([
      expect.objectContaining({
        indicateProgress: {type: 'intermediate'},
        belowProgressLeft: 'account.contactsCount:42',
      }),
    ])
    expect(mockAddingContactsSteps[0]?.bottomText).toHaveLength(10)
    expect(mockAddingContactsSteps[0]?.bottomText).not.toContain(
      'contacts.importProgress.thousandsOfContacts'
    )
    expect(mockAddingContactsSteps[0]?.belowProgressRight).toBeUndefined()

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
    expect(
      Array.map(mockAddingContactsSteps, (step) => step.indicateProgress)
    ).toEqual([
      {type: 'progress', percentage: 0},
      {type: 'progress', percentage: 67},
    ])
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

  it('keeps the previous selection on failure and retries the entire replacement in one request', async () => {
    mockFrameState.realistic = false
    mockDeviceContactsState.count = 1002
    const store = createStore()
    await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )
    const kept = Array.drop(store.get(normalizedContactsAtom), 1)
    const selection: ExtractAtomArgs<typeof submitContactsActionAtom>[0] = {
      ...onboardingSubmitParams,
      normalizeAndImportAll: false,
      numbersToImport: Array.map(
        kept,
        (one) => one.computedValues.normalizedNumber
      ),
    }
    const before = store.get(storedContactsAtom)
    mockAddingContactsSteps.length = 0
    mockSubmitSteps.length = 0
    mockImportContacts.mockClear()
    mockImportContacts.mockReturnValueOnce(
      Effect.fail(new ImportContactsQuotaReachedError())
    )

    expect(
      await Effect.runPromise(store.set(submitContactsActionAtom, selection))
    ).toBe('otherError')
    expect(store.get(storedContactsAtom)).toEqual(before)
    expect(store.get(lastFullContactsReplaceUnconfirmedAtom)).toBe(true)
    // Stays reserved for a number edit that was not submitted yet.
    expect(store.get(needsFullContactsReplaceAfterContactEditAtom)).toBe(false)
    expect(mockSubmitSteps).toEqual([])

    expect(
      await Effect.runPromise(store.set(submitContactsActionAtom, selection))
    ).toBe('success')
    const request = {
      contacts: Array.map(kept, (one) => one.computedValues.hash),
      replace: true,
    }
    expect(mockImportContacts.mock.calls).toEqual([[request], [request]])
    expect(
      Array.map(mockAddingContactsSteps, (step) => step.indicateProgress)
    ).toEqual([{type: 'intermediate'}, {type: 'intermediate'}])
    expect(store.get(lastFullContactsReplaceUnconfirmedAtom)).toBe(false)
    expect(store.get(importedContactsCountAtom)).toBe(1001)
    const updated = store.get(normalizedContactsAtom)
    expect(Array.unsafeGet(updated, 0).flags.imported).toBe(false)
    expect(
      Option.getOrUndefined(Array.unsafeGet(updated, 1001).serverHashToClient)
    ).toBe(
      `ServerToClientHash:${Array.unsafeGet(kept, 1000).computedValues.hash}`
    )
  })

  it('keeps acknowledged incremental batches when the next batch fails', async () => {
    mockFrameState.realistic = false
    mockDeviceContactsState.count = 1001
    const store = createStore()
    mockImportContacts
      .mockImplementationOnce(successfulImport)
      .mockReturnValueOnce(Effect.fail(new ImportContactsQuotaReachedError()))
    expect(
      await Effect.runPromise(
        store.set(submitContactsActionAtom, onboardingSubmitParams)
      )
    ).toBe('otherError')
    expect(store.get(importedContactsCountAtom)).toBe(1000)
    expect(store.get(lastFullContactsReplaceUnconfirmedAtom)).toBe(false)
    mockImportContacts.mockClear()
    await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )
    expect(mockImportContacts.mock.calls).toEqual([
      [{contacts: expect.objectContaining({length: 1}), replace: false}],
    ])
  })

  it('replaces with an empty list when all contacts are deselected', async () => {
    mockFrameState.realistic = false
    mockDeviceContactsState.count = 1
    const store = createStore()
    await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )
    mockImportContacts.mockClear()
    await Effect.runPromise(
      store.set(submitContactsActionAtom, {
        ...onboardingSubmitParams,
        normalizeAndImportAll: false,
        numbersToImport: [],
      })
    )
    expect(mockImportContacts.mock.calls).toEqual([
      [{contacts: [], replace: true}],
    ])
    expect(store.get(importedContactsCountAtom)).toBe(0)
  })

  it('shows the network phase before saving the import result', async () => {
    mockFrameState.realistic = true
    mockDeviceContactsState.count = 42
    mockShownTitles.length = 0
    const store = createStore()
    let titleWhenSaved: string | undefined
    const unsubscribe = store.sub(importedContactsCountAtom, () => {
      titleWhenSaved = Array.last(mockShownTitles).pipe(Option.getOrUndefined)
    })
    let importedWhenPhaseShown: number | undefined
    const phaseShown = new Promise<void>((resolve) => {
      const interval = setInterval(() => {
        if (
          !mockShownTitles.includes(
            'contacts.importProgress.titleUpdatingNetwork'
          )
        )
          return
        clearInterval(interval)
        importedWhenPhaseShown = store.get(importedContactsCountAtom)
        resolve()
      }, 1)
    })

    await Effect.runPromise(
      store.set(submitContactsActionAtom, onboardingSubmitParams)
    )
    await phaseShown
    unsubscribe()

    expect(importedWhenPhaseShown).toBe(0)
    expect(titleWhenSaved).toBe('contacts.importProgress.titleUpdatingNetwork')
    expect(store.get(importedContactsCountAtom)).toBe(42)
  })

  describe('with the own number among the contacts', () => {
    // The first device contact is the account's own number.
    async function importWithOwnNumber(
      count: number
    ): Promise<ReturnType<typeof createStore>> {
      mockFrameState.realistic = false
      mockDeviceContactsState.count = count
      mockOwnNumbers = ['+420601000100']
      const store = createStore()
      mockAddingContactsSteps.length = 0
      mockImportContacts.mockClear()
      await Effect.runPromise(
        store.set(submitContactsActionAtom, onboardingSubmitParams)
      )
      return store
    }

    it('counts only the contacts it sends', async () => {
      const store = await importWithOwnNumber(600)

      expect(mockImportContacts.mock.calls[0]?.[0].contacts).toHaveLength(599)
      expect(
        Array.map(mockAddingContactsSteps, (step) => step.belowProgressLeft)
      ).toEqual(['account.contactsCount:599'])
      expect(store.get(importedContactsCountAtom)).toBe(599)
      mockImportContacts.mockClear()
      await Effect.runPromise(
        store.set(submitContactsActionAtom, onboardingSubmitParams)
      )
      expect(mockImportContacts).not.toHaveBeenCalled()
    })

    it('leaves it out of the batch progress', async () => {
      await importWithOwnNumber(1201)

      expect(
        Array.map(mockAddingContactsSteps, (step) => step.belowProgressLeft)
      ).toEqual([
        'contacts.importProgress.addingContactsCount:0/1200',
        'contacts.importProgress.addingContactsCount:1000/1200',
      ])
      expect(
        Array.map(
          mockImportContacts.mock.calls,
          ([request]) => request.contacts.length
        )
      ).toEqual([1000, 200])
    })

    it('replaces with an empty list when only the own number stays selected', async () => {
      const store = await importWithOwnNumber(2)
      mockImportContacts.mockClear()
      await Effect.runPromise(
        store.set(submitContactsActionAtom, {
          ...onboardingSubmitParams,
          normalizeAndImportAll: false,
          numbersToImport: [
            Array.unsafeGet(store.get(normalizedContactsAtom), 0).computedValues
              .normalizedNumber,
          ],
        })
      )

      expect(mockImportContacts.mock.calls).toEqual([
        [{contacts: [], replace: true}],
      ])
    })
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
    mockOwnNumbers = []
    mockFrameState.realistic = false
    mockDeviceContactsState.count = 20
    mockDeviceContactsState.deleted = new Set()
    mockDeviceContactsState.rewrittenNumbers = new Map()
    mockShownNotifications.length = 0
  })

  afterEach(() => {
    mockImportContacts.mockImplementation(successfulImport)
  })

  it.each([
    {automaticFirst: true, failFirst: false},
    {automaticFirst: false, failFirst: false},
    {automaticFirst: true, failFirst: true},
    {automaticFirst: false, failFirst: true},
  ])(
    'keeps phone and manual removals in sync when saves overlap (automaticFirst=$automaticFirst, failFirst=$failFirst)',
    async ({automaticFirst, failFirst}) => {
      mockDeviceContactsState.count = 4
      const store = await importAllContacts()
      await resume(store)
      const all = store.get(importedContactsAtom)
      const manualSelection = Array.take(all, 3)
      const expected = Array.drop(manualSelection, 1)
      const hashes = (contacts: typeof all): Set<string> =>
        new Set(Array.map(contacts, (one) => one.computedValues.hash))
      const server = hashes(all)
      const started = Effect.unsafeMakeLatch()
      const release = Effect.unsafeMakeLatch()
      mockImportContacts.mockImplementation((request) => {
        const first = mockImportContacts.mock.calls.length === 1
        return Effect.gen(function* () {
          if (first) {
            yield* started.open
            yield* release.await
            if (failFirst)
              return yield* Effect.fail(new ImportContactsQuotaReachedError())
          }
          if (request.replace) server.clear()
          for (const hash of request.contacts) server.add(hash)
          return yield* successfulImport(request)
        })
      })

      mockDeviceContactsState.deleted = new Set([0])
      await Effect.runPromise(
        store.set(loadAndNormalizeContactsFromDeviceActionAtom)
      )
      const automatic = (): Promise<void> =>
        Effect.runPromise(store.set(removeContactsDeletedFromPhoneActionAtom))
      const manual = (): Promise<SubmitContactsResult> =>
        Effect.runPromise(
          store.set(submitContactsActionAtom, {
            normalizeAndImportAll: false,
            numbersToImport: Array.map(
              manualSelection,
              (one) => one.computedValues.normalizedNumber
            ),
            showOfferReencryptionDialog: false,
            showErrorAlerts: false,
          })
        )

      const first = automaticFirst ? automatic() : manual()
      await Effect.runPromise(started.await)
      const second = automaticFirst ? manual() : automatic()
      await Effect.runPromise(Effect.yieldNow())
      const callsBeforeRelease = mockImportContacts.mock.calls.length
      await Effect.runPromise(release.open)
      const results = await Promise.all([first, second])
      expect(callsBeforeRelease).toBe(1)
      expect(results[automaticFirst ? 1 : 0]).toBe(
        failFirst && !automaticFirst ? 'otherError' : 'success'
      )
      expect(hashes(store.get(importedContactsAtom))).toEqual(server)
      if (failFirst) {
        expect(server).toEqual(
          hashes(automaticFirst ? manualSelection : Array.drop(all, 1))
        )
        if (automaticFirst) await resume(store)
        else expect(await manual()).toBe('success')
      }

      expect(server).toEqual(hashes(expected))
      expect(hashes(store.get(importedContactsAtom))).toEqual(hashes(expected))
      expect(store.get(lastFullContactsReplaceUnconfirmedAtom)).toBe(false)
      expect(mockShownNotifications).toHaveLength(1)
    }
  )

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

  it('removes the only active contact when it is deleted from the phone', async () => {
    mockDeviceContactsState.count = 50
    const store = createStore()
    await resume(store)
    await Effect.runPromise(
      store.set(submitContactsActionAtom, {
        normalizeAndImportAll: false,
        numbersToImport: Array.map(
          Array.take(store.get(normalizedContactsAtom), 1),
          (contact) => contact.computedValues.normalizedNumber
        ),
        showOfferReencryptionDialog: false,
        manageLoadingOverlay: false,
      })
    )
    expect(store.get(importedContactsCountAtom)).toEqual(1)
    mockImportContacts.mockClear()

    mockDeviceContactsState.deleted = new Set([0])
    await resume(store)
    expect(replaceCalls()).toEqual([{replace: true, count: 0}])
    expect(store.get(importedContactsCountAtom)).toEqual(0)
    expect(store.get(storedContactsAtom)).toHaveLength(49)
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
