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
import {Effect, pipe} from 'effect'
import * as T from 'fp-ts/Task'
import {atom} from 'jotai'
import {focusAtom} from 'jotai-optics'
import {Alert} from 'react-native'
import {createCanSendMessagesAtom} from '../../../state/chat/atoms/createCanSendMessagesAtom'
import createSubmitChecklistUpdateActionAtom from '../../../state/chat/atoms/sendTradeChecklistUpdateActionAtom'
import {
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
  (get, set) => {
    const {t} = get(translationAtom)
    const areThereUpdatesToBeSent = get(areThereUpdatesToBeSentAtom)

    if (!areThereUpdatesToBeSent) return T.of(true)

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
        if (!confirmed) return false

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

/** Sends the update to the parent chat and tells whether it was delivered. */
export const sendTradeChecklistUpdateActionAtom = atom(
  null,
  (get, set, update: TradeChecklistUpdate) => {
    const {t} = get(translationAtom)
    // Another chat can be opened before the update is delivered
    const chatWithMessagesAtom = get(parentChatAtomAtom)
    return Effect.gen(function* () {
      const submitTradeChecklistUpdateAtom =
        createSubmitChecklistUpdateActionAtom(chatWithMessagesAtom)

      const canSendMessagesAtom = createCanSendMessagesAtom(
        focusAtom(chatWithMessagesAtom, (s) => s.prop('messages'))
      )

      if (!get(canSendMessagesAtom)) {
        Alert.alert(
          t('tradeChecklist.cannotSendMessages'),
          t('tradeChecklist.cannotSendMessagesDescription')
        )
        return false
      }

      if (Object.keys(update).length === 0) return true // No updates to be sent

      yield* pipe(
        set(submitTradeChecklistUpdateAtom, update),
        set(withLoadingOverlayAtom)
      )

      return true
    }).pipe(
      Effect.catchAll((e) => {
        reportError(
          'error',
          new Error('Error submitting trade checklist update'),
          {e}
        )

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
  }
)

export const submitTradeChecklistUpdatesActionAtom = atom(null, (get, set) => {
  const updates = get(updatesToBeSentAtom)
  return set(sendTradeChecklistUpdateActionAtom, updates).pipe(
    Effect.tap((sent) => {
      if (sent && get(updatesToBeSentAtom) === updates)
        set(clearUpdatesToBeSentActionAtom)
    })
  )
})
