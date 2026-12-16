import Clipboard from '@react-native-clipboard/clipboard'
import {
  type AmountData,
  type ContactReveal,
  type IdentityReveal,
  type MeetingLocationData,
  type NetworkData,
  type PickedDateTimeOption,
  type TradeChecklistUpdate,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {unixMillisecondsNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {effectToTask} from '@vexl-next/resources-utils/src/effect-helpers/TaskEitherConverter'
import {Array, Effect, Struct, pipe} from 'effect'
import * as T from 'fp-ts/Task'
import {atom} from 'jotai'
import {focusAtom} from 'jotai-optics'
import {Alert} from 'react-native'
import {createCanSendMessagesAtom} from '../../../state/chat/atoms/createCanSendMessagesAtom'
import createSubmitChecklistUpdateActionAtom from '../../../state/chat/atoms/sendTradeChecklistUpdateActionAtom'
import {type ChatIds} from '../../../state/chat/domain'
import {
  checklistChatIdsAtom,
  parentChatAtomAtom,
  tradeChecklistDataAtom,
} from '../../../state/tradeChecklist/atoms/fromChatAtoms'
import {
  areThereUpdatesToBeSentAtom,
  clearUpdatesToBeSentActionAtom,
  updatesToBeSentAtom,
} from '../../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import {updateTradeChecklistState} from '../../../state/tradeChecklist/utils'
import {translationAtom} from '../../../utils/localization/I18nProvider'
import reportError from '../../../utils/reportError'
import {globalDialogAtom} from '../../GlobalDialog'
import {withLoadingOverlayAtom} from '../../LoadingOverlayProvider'
import {availableDateTimesAtom} from '../components/DateAndTimeFlow/atoms'

export const askAreYouSureAndClearUpdatesToBeSentActionAtom = atom(
  null,
  (get, set, chat: ChatIds | undefined, draft: TradeChecklistUpdate) => {
    const isCurrentDraft = (): boolean =>
      chat === get(checklistChatIdsAtom) && draft === get(updatesToBeSentAtom)
    if (chat !== get(checklistChatIdsAtom)) return T.of(false)
    if (!get(areThereUpdatesToBeSentAtom)) return T.of(true)
    if (draft !== get(updatesToBeSentAtom)) return T.of(false)
    const {t} = get(translationAtom)

    return pipe(
      set(globalDialogAtom, {
        title: t('tradeChecklist.discardChanges'),
        subtitle: t('tradeChecklist.allChangesWillBeLost'),
        positiveButtonText: t('common.discard'),
        positiveButtonVariant: 'destructive',
        negativeButtonText: t('common.back'),
      }),
      effectToTask,
      T.map((confirmed) => {
        if (!confirmed || !isCurrentDraft()) return false

        set(clearUpdatesToBeSentActionAtom)
        return true
      })
    )
  }
)

export const dateAndTimePickUpdateToBeSentAtom = atom(
  (get) => get(updatesToBeSentAtom).dateAndTime?.picks?.dateTime
)

export const amountUpdateToBeSentAtom = atom(
  (get) => get(updatesToBeSentAtom).amount
)

export const networkUpdateToBeSentAtom = atom(
  (get) => get(updatesToBeSentAtom).network?.btcNetwork
)

export const tradeChecklistWithUpdatesMergedAtom = atom((get) => {
  const tradeChecklistData = get(tradeChecklistDataAtom)
  const update = get(updatesToBeSentAtom)
  return updateTradeChecklistState(tradeChecklistData)({
    update,
    direction: 'sent',
  })
})

export const addDateAndTimeSuggestionsActionAtom = atom(null, (get, set) => {
  const suggestions = get(availableDateTimesAtom)

  set(updatesToBeSentAtom, (updates) => ({
    ...updates,
    dateAndTime: {
      suggestions,
      timestamp: unixMillisecondsNow(),
    },
  }))
})

export const saveDateTimePickActionAtom = atom(
  null,
  (get, set, picks: PickedDateTimeOption) => {
    set(updatesToBeSentAtom, (updates) => ({
      ...updates,
      dateAndTime: {
        picks,
        timestamp: unixMillisecondsNow(),
      },
    }))
  }
)

export const addAmountActionAtom = atom(
  null,
  (get, set, amountData: AmountData) => {
    set(updatesToBeSentAtom, (updates) => ({
      ...updates,
      amount: {
        ...amountData,
        ...(amountData.tradePriceType === 'custom'
          ? {tradePriceType: 'your'}
          : {}),
        timestamp: unixMillisecondsNow(),
      },
    }))
  }
)

export const addNetworkActionAtom = atom(
  null,
  (get, set, networkData: NetworkData) => {
    set(updatesToBeSentAtom, (updates) => ({
      ...updates,
      network: {
        btcNetwork: networkData.btcNetwork,
        timestamp: unixMillisecondsNow(),
      },
    }))
  }
)

export const revealIdentityActionAtom = atom(
  null,
  (get, set, identity: IdentityReveal) => {
    set(updatesToBeSentAtom, (updates) => ({
      ...updates,
      identity: {
        ...identity,
        timestamp: unixMillisecondsNow(),
      },
    }))
  }
)

export const revealContactActionAtom = atom(
  null,
  (get, set, contact: ContactReveal) => {
    set(updatesToBeSentAtom, (updates) => ({
      ...updates,
      contact: {
        ...contact,
        timestamp: unixMillisecondsNow(),
      },
    }))
  }
)

export const addMeetingLocationActionAtom = atom(
  null,
  (get, set, locationData: MeetingLocationData) => {
    set(updatesToBeSentAtom, (updates) => ({
      ...updates,
      location: {
        data: locationData,
        timestamp: unixMillisecondsNow(),
      },
    }))
  }
)

export const submitTradeChecklistUpdatesActionAtom = atom(null, (get, set) => {
  const {t} = get(translationAtom)
  const originatingChatAtom = get(parentChatAtomAtom)
  const submittedUpdate = get(updatesToBeSentAtom)
  const submittedKeys = Struct.keys(submittedUpdate)

  return Effect.gen(function* (_) {
    const canSendMessagesAtom = createCanSendMessagesAtom(
      focusAtom(originatingChatAtom, (s) => s.prop('messages'))
    )

    if (!get(canSendMessagesAtom)) {
      if (get(parentChatAtomAtom) === originatingChatAtom) {
        Alert.alert(
          t('tradeChecklist.cannotSendMessages'),
          t('tradeChecklist.cannotSendMessagesDescription')
        )
      }
      return false
    }

    if (submittedKeys.length === 0) return true

    const submitTradeChecklistUpdateAtom =
      createSubmitChecklistUpdateActionAtom(originatingChatAtom)
    yield* _(
      set(submitTradeChecklistUpdateAtom, submittedUpdate),
      set(withLoadingOverlayAtom)
    )

    if (get(parentChatAtomAtom) === originatingChatAtom) {
      set(updatesToBeSentAtom, (currentUpdate) =>
        Struct.omit(
          currentUpdate,
          ...Array.filter(
            submittedKeys,
            (key) => currentUpdate[key] === submittedUpdate[key]
          )
        )
      )
    }

    return true
  }).pipe(
    Effect.catchAll((e) => {
      reportError(
        'error',
        new Error('Error submitting trade checklist update'),
        {e}
      )

      if (get(parentChatAtomAtom) !== originatingChatAtom)
        return Effect.succeed(false)

      return set(globalDialogAtom, {
        title: t('common.somethingWentWrong'),
        subtitle: t('common.somethingWentWrongDescription'),
        positiveButtonText: t('common.copyErrorToClipboard'),
        positiveButtonVariant: 'destructive',
        negativeButtonText: t('common.close'),
      }).pipe(
        Effect.tap((shouldCopyError) => {
          if (shouldCopyError) Clipboard.setString(JSON.stringify(e, null, 2))
        }),
        Effect.as(false)
      )
    })
  )
})
