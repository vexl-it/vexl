import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {type HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {type ServerToClientHashedNumber} from '@vexl-next/domain/src/general/ServerToClientHashedNumber'
import {IsoDatetimeString} from '@vexl-next/domain/src/utility/IsoDatetimeString.brand'
import {type ImportContactsResponse} from '@vexl-next/rest-api/src/services/contact/contracts'
import {
  Array,
  Effect,
  Exit,
  HashMap,
  HashSet,
  Schema,
  Tuple,
  pipe,
} from 'effect'
import {atom} from 'jotai'
import {Alert} from 'react-native'
import {apiAtom} from '../../../api'
import {loadingOverlayDisplayedAtom} from '../../../components/LoadingOverlayProvider'
import {
  offerProgressModalActionAtoms,
  waitUntilProgressModalIsFullyHiddenActionAtom,
  type ProgressIndication,
} from '../../../components/UploadingOfferProgressModal/atoms'
import {progressSpan} from '../../../components/UploadingOfferProgressModal/progressUtils'
import {reportContactsImportedActionAtom} from '../../../utils/analytics'
import {translationAtom} from '../../../utils/localization/I18nProvider'
import {formatInteger} from '../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../utils/localization/formattingLocaleAtom'
import reportError from '../../../utils/reportError'
import {waitForNextAnimationFrameEffect} from '../../../utils/runAfterAnimationFrames'
import {toCommonErrorMessage} from '../../../utils/useCommonErrorMessages'
import {
  fistAndSecondLevelConnectionsReachAtom,
  pruneSyncedContactHashesActionAtom,
} from '../../connections/atom/connectionStateAtom'
import {noteRecordsToReencryptCountAtom} from '../../connections/atom/noteToConnectionsAtom'
import {offersToReencryptCountAtom} from '../../connections/atom/offerToConnectionsAtom'
import {
  persistentDataAboutReachAtom,
  updatePersistentDataAboutNumberOfImportedContactsActionAtom,
} from '../../connections/atom/reachNumberWithoutClubsConnectionsMmkvAtom'
import {updateAndReencryptAllConnectionsActionAtom} from '../../connections/atom/updateAndReencryptAllConnectionsActionAtom'
import {areThereAnyMyOffersAtom} from '../../marketplace/atoms/myOffers'
import {areThereAnyMyNotesAtom} from '../../notes/atoms/notesState'
import {userPhoneNumbersAtom} from '../../session/userDataAtoms'
import {type StoredContactWithComputedValues} from '../domain'
import {
  CONTACT_IMPORT_BATCH_SIZE,
  CONTACT_IMPORT_LOCAL_PROCESSING_CHUNK_SIZE,
  CONTACT_IMPORT_PROGRESS_DIALOG_MIN_CONTACTS,
  determineContactsImportUpdatePlan,
  percentageFromProgress,
  updateStoredContactImportState,
} from './contactImportUtils'
import {
  lastFullContactsReplaceUnconfirmedAtom,
  lastImportOfContactsAtom,
  needsFullContactsReplaceAfterContactEditAtom,
  storedContactsAtom,
} from './contactsStore'
import {contactsWithoutOwnNumbersAtom} from './contactsWithoutOwnNumbersAtom'
import loadAndNormalizeContactsFromDeviceActionAtom from './loadAndNormalizeContactsFromDeviceActionAtom'
import {withContactImportLock} from './withContactImportLock'

type ContactsImportSource =
  | {
      readonly normalizeAndImportAll: true
    }
  | {
      readonly normalizeAndImportAll: false
      readonly numbersToImport: E164PhoneNumber[]
    }

type SubmitContactsActionParams = {
  readonly showOfferReencryptionDialog: boolean
  readonly manageLoadingOverlay?: boolean
  readonly showContactImportProgressDialog?: boolean
  readonly acceptEmptyGraph?: boolean
  readonly onConnectionsRefresh?: (succeeded: boolean) => void
  readonly showErrorAlerts?: boolean
} & ContactsImportSource

export type SubmitContactsResult =
  | 'success'
  | 'noContactsSelected'
  | 'permissionsNotGranted'
  | 'otherError'

interface ContactsImportUpdatePlan {
  readonly doIncrementalUpdate: boolean
  readonly newContactsToImport: readonly StoredContactWithComputedValues[]
}

interface ImportedContactsToServer {
  readonly importedNumbers: HashSet.HashSet<E164PhoneNumber>
  readonly hashedNumbersToServerClientHash: HashMap.HashMap<
    HashedPhoneNumber,
    ServerToClientHashedNumber
  >
}

interface ContactImportProgressParams {
  readonly enabled: boolean
}

const showContactImportProgressStepActionAtom = atom(
  null,
  (
    get,
    set,
    {
      enabled,
      title,
      belowProgressLeft,
      belowProgressRight,
      indicateProgress,
    }: ContactImportProgressParams & {
      readonly title: string
      readonly belowProgressLeft?: string
      readonly belowProgressRight?: string
      readonly indicateProgress: ProgressIndication
    }
  ) => {
    if (!enabled) return

    const {t} = get(translationAtom)

    set(offerProgressModalActionAtoms.show, {
      title,
      bottomText: t('contacts.importProgress.bottomTextCanTakeAWhile'),
      belowProgressLeft,
      belowProgressRight,
      indicateProgress,
    })
  }
)

const showContactImportLoaderStepActionAtom = atom(
  null,
  (
    get,
    set,
    {
      enabled,
      title,
    }: ContactImportProgressParams & {
      readonly title: string
    }
  ) => {
    set(showContactImportProgressStepActionAtom, {
      enabled,
      title,
      indicateProgress: {type: 'loader'},
    })
  }
)

const showContactImportCountProgressActionAtom = atom(
  null,
  (
    get,
    set,
    {
      enabled,
      title,
      processed,
      total,
    }: ContactImportProgressParams & {
      readonly title: string
      readonly processed: number
      readonly total: number
    }
  ) => {
    if (!enabled) return

    const {t} = get(translationAtom)
    const locale = get(formattingLocaleAtom)
    const percentage = percentageFromProgress({processed, total})

    set(showContactImportProgressStepActionAtom, {
      enabled,
      title,
      belowProgressLeft: t('contacts.importProgress.addingContactsCount', {
        imported: formatInteger(processed, locale),
        count: total,
      }),
      belowProgressRight: t('progressBar.percentDone', {
        percentDone: formatInteger(percentage, locale),
      }),
      indicateProgress: {type: 'progress', percentage},
    })
  }
)

const waitForContactImportProgressFrameActionAtom = atom(
  null,
  (get, set, {enabled}: ContactImportProgressParams): Effect.Effect<void> => {
    return enabled ? waitForNextAnimationFrameEffect() : Effect.void
  }
)

const hideContactImportProgressActionAtom = atom(
  null,
  (get, set, {enabled}: ContactImportProgressParams) => {
    if (enabled) {
      set(offerProgressModalActionAtoms.hide)
    }
  }
)

const showContactImportProgressDoneActionAtom = atom(
  null,
  (get, set, {enabled}: ContactImportProgressParams): Effect.Effect<void> => {
    if (!enabled) return Effect.void

    const {t} = get(translationAtom)

    return set(offerProgressModalActionAtoms.hideDeffered, {
      data: {
        title: t('contacts.importProgress.titleDone'),
        bottomText: t('contacts.importProgress.bottomTextDone'),
        belowProgressLeft: t('contacts.importProgress.belowProgressLeftDone'),
        belowProgressRight: t('progressBar.DONE'),
        indicateProgress: {
          type: 'done',
        },
      },
      delayMs: 1000,
    })
  }
)

const prepareContactsForImportActionAtom = atom(
  null,
  (
    get,
    set,
    {
      normalizeAndImportAll,
      showContactImportProgressDialog,
    }: Pick<ContactsImportSource, 'normalizeAndImportAll'> & {
      readonly showContactImportProgressDialog: boolean
    }
  ) => {
    if (!normalizeAndImportAll) return Effect.void

    const {t} = get(translationAtom)

    return Effect.gen(function* (_) {
      set(showContactImportLoaderStepActionAtom, {
        enabled: showContactImportProgressDialog,
        title: t('contacts.importProgress.titleReadingContacts'),
      })

      const titlePreparingContacts = t(
        'contacts.importProgress.titlePreparingContacts'
      )
      yield* _(
        set(loadAndNormalizeContactsFromDeviceActionAtom, {
          onContactsLoaded: () => {
            set(showContactImportLoaderStepActionAtom, {
              enabled: showContactImportProgressDialog,
              title: titlePreparingContacts,
            })
          },
          onNormalizationProgress: ({total, percentDone}) => {
            set(showContactImportCountProgressActionAtom, {
              enabled: showContactImportProgressDialog,
              title: titlePreparingContacts,
              processed: Math.round(total * percentDone),
              total,
            })
          },
        })
      )
    })
  }
)

const determineContactsImportUpdatePlanActionAtom = atom(
  null,
  (
    get,
    set,
    {
      contactsImportSource,
      resendImportedContacts,
      showContactImportProgressDialog,
    }: {
      readonly contactsImportSource: ContactsImportSource
      readonly resendImportedContacts: boolean
      readonly showContactImportProgressDialog: boolean
    }
  ): Effect.Effect<ContactsImportUpdatePlan> => {
    const {t} = get(translationAtom)

    return Effect.gen(function* (_) {
      // Older clients marked own numbers imported locally but never sent them.
      // Keep them out of both the removal check and the upload lookup.
      const allContacts = get(contactsWithoutOwnNumbersAtom)
      const forceFullReplace =
        get(needsFullContactsReplaceAfterContactEditAtom) ||
        get(lastFullContactsReplaceUnconfirmedAtom)
      const numbersToImport = contactsImportSource.normalizeAndImportAll
        ? Array.map(allContacts, (one) => one.computedValues.normalizedNumber)
        : contactsImportSource.numbersToImport
      const numbersToImportSet = HashSet.fromIterable(numbersToImport)
      const contactsToCheckTotal = allContacts.length + numbersToImport.length

      let checkedContactsCount = 0
      const allContactsByNumber = new Map<
        E164PhoneNumber,
        StoredContactWithComputedValues
      >()
      let someContactsShouldBeRemovedFromImport = false
      const contactsToImport: StoredContactWithComputedValues[] = []

      set(showContactImportCountProgressActionAtom, {
        enabled: showContactImportProgressDialog,
        title: t('contacts.importProgress.titleCheckingContacts'),
        processed: checkedContactsCount,
        total: contactsToCheckTotal,
      })

      for (const contactsChunk of pipe(
        allContacts,
        Array.chunksOf(CONTACT_IMPORT_LOCAL_PROCESSING_CHUNK_SIZE)
      )) {
        pipe(
          contactsChunk,
          Array.forEach((contact) => {
            allContactsByNumber.set(
              contact.computedValues.normalizedNumber,
              contact
            )
          })
        )
        someContactsShouldBeRemovedFromImport ||= pipe(
          contactsChunk,
          Array.some(
            (one) =>
              one.flags.imported &&
              !HashSet.has(
                numbersToImportSet,
                one.computedValues.normalizedNumber
              )
          )
        )
        checkedContactsCount += contactsChunk.length
        set(showContactImportCountProgressActionAtom, {
          enabled: showContactImportProgressDialog,
          title: t('contacts.importProgress.titleCheckingContacts'),
          processed: checkedContactsCount,
          total: contactsToCheckTotal,
        })
        yield* _(
          set(waitForContactImportProgressFrameActionAtom, {
            enabled: showContactImportProgressDialog,
          })
        )
      }

      for (const numbersToImportChunk of pipe(
        numbersToImport,
        Array.chunksOf(CONTACT_IMPORT_LOCAL_PROCESSING_CHUNK_SIZE)
      )) {
        pipe(
          numbersToImportChunk,
          Array.forEach((numberToImport) => {
            const contact = allContactsByNumber.get(numberToImport)
            if (contact !== undefined) contactsToImport.push(contact)
          })
        )
        checkedContactsCount += numbersToImportChunk.length
        set(showContactImportCountProgressActionAtom, {
          enabled: showContactImportProgressDialog,
          title: t('contacts.importProgress.titleCheckingContacts'),
          processed: checkedContactsCount,
          total: contactsToCheckTotal,
        })
        yield* _(
          set(waitForContactImportProgressFrameActionAtom, {
            enabled: showContactImportProgressDialog,
          })
        )
      }

      return determineContactsImportUpdatePlan({
        contactsThatShouldBeImported: contactsToImport,
        someContactsShouldBeRemovedFromImport,
        forceFullReplace,
        resendImportedContacts,
      })
    })
  }
)

const updateStoredContactsAfterImportActionAtom = atom(
  null,
  (
    get,
    set,
    {
      doIncrementalUpdate,
      hashedNumbersToServerClientHash,
      importedNumbers,
    }: ImportedContactsToServer &
      Pick<ContactsImportUpdatePlan, 'doIncrementalUpdate'>
  ) => {
    return Effect.sync(() => {
      // The import spans server calls and animation frames, so the store can
      // be written to while it runs (vcard import, manually added contact,
      // contact resolved as seen, ...). Apply the import state as a single
      // synchronous functional update over the current value instead of
      // overwriting the store with a chunk-processed stale snapshot -
      // updateStoredContactImportState is a cheap per-contact mapping, so
      // chunking is not needed to keep the UI responsive.
      const ownNumbers = get(userPhoneNumbersAtom)
      set(storedContactsAtom, (prev) =>
        Array.map(prev, (contact) =>
          updateStoredContactImportState({
            contact,
            ownNumbers,
            doIncrementalUpdate,
            hashedNumbersToServerClientHash,
            importedNumbers,
          })
        )
      )
      set(pruneSyncedContactHashesActionAtom)
    })
  }
)

const importContactsAndUpdateStoredContactsActionAtom = atom(
  null,
  (
    get,
    set,
    {
      doIncrementalUpdate,
      newContactsToImport,
      showContactImportProgressDialog,
    }: ContactsImportUpdatePlan & {
      readonly showContactImportProgressDialog: boolean
    }
  ) => {
    const contactApi = get(apiAtom).contact
    const {t} = get(translationAtom)

    return Effect.gen(function* (_) {
      const totalContactsToImport = newContactsToImport.length
      const batches = doIncrementalUpdate
        ? Array.chunksOf(newContactsToImport, CONTACT_IMPORT_BATCH_SIZE)
        : [newContactsToImport]
      const title = t('contacts.importProgress.titleAddingContacts')

      if (totalContactsToImport === 0) {
        set(showContactImportLoaderStepActionAtom, {
          enabled: showContactImportProgressDialog,
          title,
        })
      } else if (batches.length > 1) {
        set(showContactImportCountProgressActionAtom, {
          enabled: showContactImportProgressDialog,
          title,
          processed: 0,
          total: totalContactsToImport,
        })
      } else if (showContactImportProgressDialog) {
        // A single request has no intermediate acknowledgements to count.
        const locale = get(formattingLocaleAtom)
        set(offerProgressModalActionAtoms.show, {
          title,
          indicateProgress: {type: 'intermediate'},
          belowProgressLeft: t('account.contactsCount', {
            count: totalContactsToImport,
            replace: {count: formatInteger(totalContactsToImport, locale)},
          }),
          bottomText: [
            t('contacts.importProgress.bottomTextCanTakeAWhile'),
            totalContactsToImport >= CONTACT_IMPORT_PROGRESS_DIALOG_MIN_CONTACTS
              ? t('contacts.importProgress.largeList')
              : t('contacts.importProgress.keepOpen'),
            t('contacts.importProgress.namesStayPrivate'),
            t('contacts.importProgress.stillWorking'),
            t('contacts.importProgress.hashedNumbers'),
            totalContactsToImport >= 2000
              ? t('contacts.importProgress.thousandsOfContacts')
              : t('contacts.importProgress.bottomTextCanTakeAWhile'),
            t('contacts.importProgress.keepOpen'),
            t('contacts.importProgress.discoverOffers'),
            t('contacts.importProgress.stillProcessing'),
            t('contacts.importProgress.longWait'),
          ],
        })
        yield* _(waitForNextAnimationFrameEffect())
      }

      let processed = 0
      const responses: ImportContactsResponse[] = []

      if (!doIncrementalUpdate) {
        // A lost response can leave the server on the new selection.
        set(lastFullContactsReplaceUnconfirmedAtom, true)
      }

      yield* _(
        Effect.gen(function* (_) {
          for (const batch of batches) {
            const response = yield* _(
              contactApi.importContacts({
                contacts: Array.map(batch, (one) => one.computedValues.hash),
                replace: !doIncrementalUpdate,
              })
            )
            responses.push(response)
            processed += batch.length
            if (processed < totalContactsToImport) {
              set(showContactImportCountProgressActionAtom, {
                enabled: showContactImportProgressDialog,
                title,
                processed,
                total: totalContactsToImport,
              })
            }
          }

          // Saving a large list blocks the JS thread for seconds, so the next
          // phase has to be on screen before it starts.
          set(showContactImportLoaderStepActionAtom, {
            enabled: showContactImportProgressDialog,
            title: t('contacts.importProgress.titleUpdatingNetwork'),
          })
          yield* _(
            set(waitForContactImportProgressFrameActionAtom, {
              enabled: showContactImportProgressDialog,
            }),
            Effect.repeatN(1)
          )
        }),
        Effect.onExit((exit) => {
          if (Exit.isFailure(exit) && !doIncrementalUpdate) return Effect.void

          return set(updateStoredContactsAfterImportActionAtom, {
            importedNumbers: pipe(
              newContactsToImport,
              Array.take(processed),
              Array.map((one) => one.computedValues.normalizedNumber),
              HashSet.fromIterable
            ),
            hashedNumbersToServerClientHash: pipe(
              responses,
              Array.flatMap((one) => one.phoneNumberHashesToServerToClientHash),
              Array.map(({hashedNumber, serverToClientHash}) =>
                Tuple.make(hashedNumber, serverToClientHash)
              ),
              HashMap.fromIterable
            ),
            doIncrementalUpdate,
          })
        })
      )
    })
  }
)

const syncNetworkAfterContactsImportActionAtom = atom(
  null,
  (
    get,
    set,
    {
      manageLoadingOverlay,
      showContactImportProgressDialog,
      showOfferReencryptionDialog,
      acceptEmptyGraph,
      onConnectionsRefresh,
    }: {
      readonly manageLoadingOverlay: boolean
      readonly showContactImportProgressDialog: boolean
      readonly showOfferReencryptionDialog: boolean
      readonly acceptEmptyGraph?: boolean
      readonly onConnectionsRefresh?: (succeeded: boolean) => void
    }
  ) => {
    const {t} = get(translationAtom)
    const locale = get(formattingLocaleAtom)
    const areThereAnyMyOffers = get(areThereAnyMyOffersAtom)
    const areThereAnyMyNotes = get(areThereAnyMyNotesAtom)

    // Offers and notes are re-encrypted one batch after another but report into
    // the same dialog. Each batch gets its own part of the bar - sized by how
    // many items it is expected to process - so the bar never restarts at 0
    // when the notes batch takes over.
    const offersToReencryptCount = get(offersToReencryptCountAtom)
    const noteRecordsToReencryptCount = get(noteRecordsToReencryptCountAtom)
    const totalWeight = offersToReencryptCount + noteRecordsToReencryptCount
    const offersProgressSpan = progressSpan({
      weight: offersToReencryptCount,
      weightBefore: 0,
      totalWeight,
    })
    const notesProgressSpan = progressSpan({
      weight: noteRecordsToReencryptCount,
      weightBefore: offersToReencryptCount,
      totalWeight,
    })

    return Effect.gen(function* (_) {
      if (
        (areThereAnyMyOffers || areThereAnyMyNotes) &&
        showOfferReencryptionDialog
      ) {
        if (manageLoadingOverlay) {
          set(loadingOverlayDisplayedAtom, false)
        }
        set(offerProgressModalActionAtoms.show, {
          // The offers batch runs first, so lead with the offers title unless
          // there are only notes to refresh.
          title: areThereAnyMyOffers
            ? t('contacts.refreshingOffers.title')
            : t('contacts.refreshingNotes.title'),
          bottomText: t(
            'offerForm.offerEncryption.dontCloseTheAppCanTakeAWhile'
          ),
          belowProgressLeft: t('contacts.importProgress.titleUpdatingNetwork'),
          indicateProgress: {type: 'intermediate'},
        })

        yield* _(
          set(updateAndReencryptAllConnectionsActionAtom, {
            onConnectionsRefresh,
            onOfferProgress: ({offerI, totalOffers, progress}) => {
              set(offerProgressModalActionAtoms.showStep, {
                aggregateProgress: {
                  processingIndex: offerI,
                  totalToProcess: totalOffers,
                  span: offersProgressSpan,
                },
                progress,
                textData: {
                  title: t('contacts.refreshingOffers.title'),
                  belowProgressLeft: t(
                    'contacts.refreshingOffers.belowProgressLeft',
                    {
                      i: formatInteger(offerI + 1, locale),
                      count: totalOffers,
                    }
                  ),
                  bottomText: t(
                    'offerForm.offerEncryption.dontCloseTheAppCanTakeAWhile'
                  ),
                },
              })
            },
            onNoteProgress: ({noteI, totalNotes, progress}) => {
              set(offerProgressModalActionAtoms.showStep, {
                aggregateProgress: {
                  processingIndex: noteI,
                  totalToProcess: totalNotes,
                  span: notesProgressSpan,
                },
                progress,
                textData: {
                  title: t('contacts.refreshingNotes.title'),
                  belowProgressLeft: t(
                    'contacts.refreshingNotes.belowProgressLeft',
                    {
                      i: formatInteger(noteI + 1, locale),
                      count: totalNotes,
                    }
                  ),
                  bottomText: t(
                    'offerForm.offerEncryption.dontCloseTheAppCanTakeAWhile'
                  ),
                },
              })
            },
            isInBackground: false,
            acceptEmptyGraph,
          })
        )

        const refreshingDoneCopy =
          areThereAnyMyOffers && areThereAnyMyNotes
            ? {
                title: t('contacts.refreshingNotesAndOffers.titleDone'),
                bottomText: t(
                  'contacts.refreshingNotesAndOffers.bottomTextDone'
                ),
                belowProgressLeft: t(
                  'contacts.refreshingNotesAndOffers.belowProgressLeftDone'
                ),
              }
            : areThereAnyMyNotes
              ? {
                  title: t('contacts.refreshingNotes.titleDone'),
                  bottomText: t('contacts.refreshingNotes.bottomTextDone'),
                  belowProgressLeft: t(
                    'contacts.refreshingNotes.belowProgressLeftDone'
                  ),
                }
              : {
                  title: t('contacts.refreshingOffers.titleDone'),
                  bottomText: t('contacts.refreshingOffers.bottomTextDone'),
                  belowProgressLeft: t(
                    'contacts.refreshingOffers.belowProgressLeftDone'
                  ),
                }

        yield* _(
          set(offerProgressModalActionAtoms.hideDeffered, {
            data: {
              ...refreshingDoneCopy,
              belowProgressRight: t('progressBar.DONE'),
              indicateProgress: {
                type: 'done',
              },
            },
            delayMs: 3000,
          })
        )
      } else {
        set(showContactImportLoaderStepActionAtom, {
          enabled: showContactImportProgressDialog,
          title: t('contacts.importProgress.titleUpdatingNetwork'),
        })
        yield* _(
          set(updateAndReencryptAllConnectionsActionAtom, {
            onConnectionsRefresh,
            isInBackground: false,
            acceptEmptyGraph,
          })
        )
        yield* _(
          set(showContactImportProgressDoneActionAtom, {
            enabled: showContactImportProgressDialog,
          })
        )
      }
    })
  }
)

export const submitContactsUnderLockActionAtom = atom(
  null,
  (
    get,
    set,
    params: SubmitContactsActionParams
  ): Effect.Effect<SubmitContactsResult> => {
    const {t} = get(translationAtom)
    const showContactImportProgressDialog =
      params.showContactImportProgressDialog ?? false
    const manageLoadingOverlay =
      (params.manageLoadingOverlay ?? true) && !showContactImportProgressDialog

    return Effect.gen(function* (_) {
      if (manageLoadingOverlay) set(loadingOverlayDisplayedAtom, true)

      yield* _(
        set(prepareContactsForImportActionAtom, {
          normalizeAndImportAll: params.normalizeAndImportAll,
          showContactImportProgressDialog,
        })
      )

      const importUpdatePlan = yield* _(
        set(determineContactsImportUpdatePlanActionAtom, {
          contactsImportSource: params,
          // An empty graph is only genuine once the server holds every contact
          // again, so contacts already marked as imported are sent too.
          resendImportedContacts: params.acceptEmptyGraph ?? false,
          showContactImportProgressDialog,
        })
      )

      yield* _(
        set(importContactsAndUpdateStoredContactsActionAtom, {
          ...importUpdatePlan,
          showContactImportProgressDialog,
        })
      )
      // Must precede the sync: a stale count would make the reach-drop guard
      // reject a graph the user emptied on purpose.
      set(updatePersistentDataAboutNumberOfImportedContactsActionAtom)

      yield* _(
        set(syncNetworkAfterContactsImportActionAtom, {
          onConnectionsRefresh: params.onConnectionsRefresh,
          manageLoadingOverlay,
          showContactImportProgressDialog,
          showOfferReencryptionDialog: params.showOfferReencryptionDialog,
          acceptEmptyGraph: params.acceptEmptyGraph,
        })
      )

      set(
        lastImportOfContactsAtom,
        Schema.decodeSync(IsoDatetimeString)(new Date().toISOString())
      )
      set(needsFullContactsReplaceAfterContactEditAtom, false)
      set(lastFullContactsReplaceUnconfirmedAtom, false)

      set(
        persistentDataAboutReachAtom,
        get(fistAndSecondLevelConnectionsReachAtom)
      )
    }).pipe(
      Effect.tapError((e) => {
        set(hideContactImportProgressActionAtom, {
          enabled: showContactImportProgressDialog,
        })

        const alert = (message: string): void => {
          if (params.showErrorAlerts ?? true) Alert.alert(message)
        }

        if (e._tag === 'InitialImportContactsQuotaReachedError') {
          alert(t('contacts.initialImportContactsQuotaReachedError'))
          return Effect.void
        }
        if (e._tag === 'ImportContactsQuotaReachedError') {
          alert(t('contacts.importContactsQuotaReachedError'))
          return Effect.void
        }
        if (e._tag !== 'ContactsPermissionsNotGrantedError') {
          reportError('error', new Error('error while submitting contacts'), {
            e,
          })
        }

        if (e._tag !== 'ContactsPermissionsNotGrantedError')
          alert(toCommonErrorMessage(e, t) ?? t('common.somethingWentWrong'))

        return Effect.void
      }),
      Effect.match({
        onFailure: (e): 'permissionsNotGranted' | 'otherError' => {
          if (e._tag === 'ContactsPermissionsNotGrantedError')
            return 'permissionsNotGranted'
          return 'otherError'
        },
        onSuccess: (): 'success' | 'noContactsSelected' => {
          if (
            params.normalizeAndImportAll &&
            get(contactsWithoutOwnNumbersAtom).length === 0
          ) {
            return 'noContactsSelected'
          }
          return 'success'
        },
      }),
      Effect.tap((result) => {
        if (result === 'success') set(reportContactsImportedActionAtom)
      }),
      // Callers show dialogs/alerts right after this effect resolves. A native
      // dialog presented while the progress modal is still dismissing is
      // silently dropped on iOS, so do not resolve until it is fully gone.
      Effect.tap(() => set(waitUntilProgressModalIsFullyHiddenActionAtom)),
      Effect.ensuring(
        Effect.sync(() => {
          if (manageLoadingOverlay) {
            set(loadingOverlayDisplayedAtom, false)
          }
        })
      )
    )
  }
)

export const submitContactsActionAtom = atom(
  null,
  (get, set, params: SubmitContactsActionParams) =>
    set(submitContactsUnderLockActionAtom, params).pipe(
      withContactImportLock(get, 'otherError')
    )
)
