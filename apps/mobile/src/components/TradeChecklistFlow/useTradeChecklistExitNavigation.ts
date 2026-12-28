import {useNavigation} from '@react-navigation/native'
import {Effect} from 'effect'
import {useSetAtom, useStore} from 'jotai'
import {useCallback} from 'react'
import {type TradeChecklistStackScreenProps} from '../../navigationTypes'
import {
  chatWithMessagesKeys,
  parentChatAtomAtom,
} from '../../state/tradeChecklist/atoms/fromChatAtoms'
import {
  areThereUpdatesToBeSentAtom,
  updatesToBeSentAtom,
} from '../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import {submitTradeChecklistUpdatesActionAtom} from './atoms/updatesToBeSentAtom'
import {useWasOpenFromAgreeOnTradeDetailsScreen} from './utils'

export function useSubmitTradeChecklistAndReturnToChat(
  onSubmitFailed?: () => void
): () => void {
  const navigation =
    useNavigation<
      TradeChecklistStackScreenProps<'AgreeOnTradeDetails'>['navigation']
    >()
  const store = useStore()
  const submitTradeChecklistUpdates = useSetAtom(
    submitTradeChecklistUpdatesActionAtom
  )

  return useCallback(() => {
    const originatingChatAtom = store.get(parentChatAtomAtom)
    const chatKeys = store.get(chatWithMessagesKeys)
    const submittedUpdate = store.get(updatesToBeSentAtom)

    void Effect.runPromise(submitTradeChecklistUpdates()).then((success) => {
      if (
        !navigation.isFocused() ||
        store.get(parentChatAtomAtom) !== originatingChatAtom
      ) {
        return
      }

      if (success) {
        if (!store.get(areThereUpdatesToBeSentAtom)) {
          navigation.popTo('ChatDetail', chatKeys)
        }
      } else if (store.get(updatesToBeSentAtom) === submittedUpdate) {
        onSubmitFailed?.()
      }
    })
  }, [navigation, onSubmitFailed, store, submitTradeChecklistUpdates])
}

export function useTradeChecklistExitNavigation(
  onSubmitFailed?: () => void
): () => void {
  const navigation =
    useNavigation<
      TradeChecklistStackScreenProps<'AgreeOnTradeDetails'>['navigation']
    >()
  const wasOpenFromAgreeOnTradeDetailsScreen =
    useWasOpenFromAgreeOnTradeDetailsScreen()
  const submitAndReturnToChat =
    useSubmitTradeChecklistAndReturnToChat(onSubmitFailed)

  return useCallback(() => {
    if (wasOpenFromAgreeOnTradeDetailsScreen) {
      navigation.popTo('AgreeOnTradeDetails')
      return
    }

    submitAndReturnToChat()
  }, [navigation, submitAndReturnToChat, wasOpenFromAgreeOnTradeDetailsScreen])
}
