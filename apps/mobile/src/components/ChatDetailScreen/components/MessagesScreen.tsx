import {useFocusEffect} from '@react-navigation/native'
import {type ChatMessageId} from '@vexl-next/domain/src/general/messaging'
import {Screen, Stack} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Effect} from 'effect/index'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useCallback} from 'react'
import {KeyboardController} from 'react-native-keyboard-controller'
import {fetchAndStoreMessagesForInboxHandleNotificationsActionAtom} from '../../../state/chat/atoms/fetchNewMessagesActionAtom'
import isNoteChatOrigin from '../../../state/chat/utils/isNoteChatOrigin'
import {useStatusBarStyleForScreen} from '../../../state/statusBarStyleAtom'
import * as fromChatAtoms from '../../../state/tradeChecklist/atoms/fromChatAtoms'
import {showTradePlanIntroIfNeededActionAtom} from '../../../state/tradePlan/atoms/showTradePlanIntroIfNeededActionAtom'
import {useAppState} from '../../../utils/useAppState'
import {chatMolecule} from '../atoms'
import AttachImageMenu from './AttachImageMenu'
import {ChatActionButtons} from './ChatActionButtons'
import ChatTextInput from './ChatTextInput'
import MarkAsReadWhenRendered from './MarkAsReadWhenRendered'
import MessageActionsOverlay from './MessageActionsOverlay'
import MessagesList from './MessagesList'
import {MessagesScreenChatHeader} from './MessagesScreenChatHeader'
import StickyHeader from './StickyHeader'
import {TradePlanLine, useIsPlanStarted} from './TradePlan/TradePlanLine'

function MessagesScreen({
  targetMessageId,
}: {
  targetMessageId?: ChatMessageId | undefined
}): React.ReactElement {
  const {
    canSendMessagesAtom,
    chatAtom,
    chatIdAtom,
    otherSideSupportsTradingChecklistAtom,
    publicKeyPemBase64Atom,
  } = useMolecule(chatMolecule)
  useStatusBarStyleForScreen('secondary')
  const canSendMessages = useAtomValue(canSendMessagesAtom)
  const otherSideSupportsTradingChecklist = useAtomValue(
    otherSideSupportsTradingChecklistAtom
  )
  const {origin} = useAtomValue(chatAtom)
  const canPlanTrade =
    canSendMessages &&
    !!otherSideSupportsTradingChecklist &&
    !isNoteChatOrigin(origin)
  const isPlanStarted = useIsPlanStarted()
  const showTradePlanIntroIfNeeded = useSetAtom(
    showTradePlanIntroIfNeededActionAtom
  )
  const chatId = useAtomValue(chatIdAtom)
  const inboxKey = useAtomValue(publicKeyPemBase64Atom)
  const setParentChat = useSetAtom(fromChatAtoms.setParentChatActionAtom)
  const fetchAndStoreMessagesForInbox = useSetAtom(
    fetchAndStoreMessagesForInboxHandleNotificationsActionAtom
  )
  // sets parent chat for checklist as user can interact with it directly from chat
  // without going through trade checklist flow; focus restores it after another chat.
  useFocusEffect(
    useCallback(() => {
      setParentChat({chatId, inboxKey})
    }, [chatId, inboxKey, setParentChat])
  )

  useFocusEffect(
    useCallback(() => {
      if (canPlanTrade) Effect.runFork(showTradePlanIntroIfNeeded())
    }, [canPlanTrade, showTradePlanIntroIfNeeded])
  )

  // The message list only makes room for the keyboard when it sees it open,
  // so it must not stay open across entering or leaving the chat.
  useFocusEffect(
    useCallback(() => {
      void KeyboardController.dismiss()
      return () => {
        void KeyboardController.dismiss()
      }
    }, [])
  )

  useAppState(
    useCallback(() => {
      fetchAndStoreMessagesForInbox({
        key: inboxKey,
      }).pipe(Effect.runFork)
    }, [fetchAndStoreMessagesForInbox, inboxKey])
  )

  return (
    <>
      <MarkAsReadWhenRendered />
      <Screen
        safeAreasBackgroundColor="$backgroundSecondary"
        navigationBar={null}
        noHorizontalPadding
        footer={canSendMessages ? <ChatTextInput /> : <ChatActionButtons />}
        footerSitsOnKeyboard
        footerFrameProps={{
          backgroundColor: '$backgroundSecondary',
          paddingHorizontal: 0,
          paddingTop: 0,
        }}
      >
        <Stack flex={1}>
          <MessagesScreenChatHeader />
          {isPlanStarted && canSendMessages ? (
            <TradePlanLine />
          ) : (
            <StickyHeader />
          )}
          <Stack f={1}>
            <MessagesList targetMessageId={targetMessageId} />
          </Stack>
        </Stack>
      </Screen>
      <MessageActionsOverlay />
      <AttachImageMenu />
    </>
  )
}

export default MessagesScreen
