import {useNavigation} from '@react-navigation/native'
import {Checklist, EyeShut, type NavigationBarAction} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {useAtomValue} from 'jotai'
import {type RootStackScreenProps} from '../../../navigationTypes'
import isNoteChatOrigin from '../../../state/chat/utils/isNoteChatOrigin'
import {tradePlanEnabledAtom} from '../../../utils/preferences'
import {chatMolecule} from '../atoms'
import useOpenExchangeDetails from './useOpenExchangeDetails'

export default function useChatHeaderRightActions(): NavigationBarAction[] {
  const navigation =
    useNavigation<RootStackScreenProps<'ChatDetail'>['navigation']>()
  const {canSendMessagesAtom, chatAtom, chatIdAtom, publicKeyPemBase64Atom} =
    useMolecule(chatMolecule)
  const canSendMessages = useAtomValue(canSendMessagesAtom)
  const chat = useAtomValue(chatAtom)
  const chatId = useAtomValue(chatIdAtom)
  const inboxKey = useAtomValue(publicKeyPemBase64Atom)
  const isTradePlanEnabled = useAtomValue(tradePlanEnabledAtom)
  const openExchangeDetails = useOpenExchangeDetails()

  const exchangeDetailsAction: NavigationBarAction = {
    icon: EyeShut,
    disabled: !canSendMessages,
    onPress: openExchangeDetails,
  }

  if (isNoteChatOrigin(chat.origin) || isTradePlanEnabled)
    return [exchangeDetailsAction]

  return [
    exchangeDetailsAction,
    {
      icon: Checklist,
      onPress: () => {
        navigation.navigate('TradeChecklistFlow', {
          screen: 'AgreeOnTradeDetails',
          chatId,
          inboxKey,
        })
      },
    },
  ]
}
