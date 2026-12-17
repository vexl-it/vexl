/**
 * Regression tests for the onboarding contact import flow (fresh device).
 * Runs the REAL pipeline - loadContactsFromDevice -> normalize -> plan ->
 * import -> update imported flags -> persist - with only device IO, network
 * and UI mocked.
 */
import {ImportContactsQuotaReachedError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {Array, Effect, Option} from 'effect'
import {createStore, type ExtractAtomArgs} from 'jotai'
import {type ShownData} from '../../../components/UploadingOfferProgressModal/atoms'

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

const mockDeviceContactsState = {count: 42}

jest.mock('../getDeviceContactsFromSystem', () => ({
  getDeviceContactsFromSystem: jest.fn(async () =>
    globalThis.Array.from({length: mockDeviceContactsState.count}, (_, i) => ({
      id: `contact-${i}`,
      firstName: `First${i}`,
      lastName: `Last${i}`,
      name: `First${i} Last${i}`,
      phoneNumbers: [
        {label: 'mobile', number: `+420601${String(100 + i).padStart(6, '0')}`},
      ],
    }))
  ),
}))

jest.mock('../../../utils/localization/I18nProvider', () => {
  const {atom} = jest.requireActual('jotai')
  const t = (
    key: string,
    params?: {count?: number; imported?: string; total?: string}
  ): string => {
    if (params?.count !== undefined) return `${key}:${params.count}`
    if (params?.total !== undefined)
      return `${key}:${params.imported}/${params.total}`
    return key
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
}): Effect.Effect<unknown, ImportContactsQuotaReachedError> => {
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

// eslint-disable-next-line import/first
import {
  importedContactsCountAtom,
  needsFullContactsReplaceAfterContactEditAtom,
  normalizedContactsAtom,
  storedContactsAtom,
} from './contactsStore'
// eslint-disable-next-line import/first
import {dummySession} from '../../session/dummySesssion'
// eslint-disable-next-line import/first
import loadAndNormalizeContactsFromDeviceActionAtom from './loadAndNormalizeContactsFromDeviceActionAtom'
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
    mockAddingContactsSteps.length = 0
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
    expect(store.get(needsFullContactsReplaceAfterContactEditAtom)).toBe(true)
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
    expect(store.get(needsFullContactsReplaceAfterContactEditAtom)).toBe(false)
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
    expect(store.get(needsFullContactsReplaceAfterContactEditAtom)).toBe(false)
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
    afterEach(() => {
      jest.restoreAllMocks()
    })

    // The stored hash of the first device contact becomes the account's hash.
    async function importWithOwnNumber(
      count: number
    ): Promise<ReturnType<typeof createStore>> {
      mockFrameState.realistic = false
      mockDeviceContactsState.count = count
      const store = createStore()
      await Effect.runPromise(
        store.set(loadAndNormalizeContactsFromDeviceActionAtom)
      )
      jest.replaceProperty(dummySession, 'sessionCredentials', {
        ...dummySession.sessionCredentials,
        hash: Array.unsafeGet(store.get(normalizedContactsAtom), 0)
          .computedValues.hash,
      })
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
      // It stays selected, so the next submit has nothing new to send.
      expect(store.get(importedContactsCountAtom)).toBe(600)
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
