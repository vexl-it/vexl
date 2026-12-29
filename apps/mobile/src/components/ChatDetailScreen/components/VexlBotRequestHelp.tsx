import {useNavigation} from '@react-navigation/native'
import {Button, Checklist, XStack} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {useAtomValue} from 'jotai'
import {useCallback} from 'react'
import {type RootStackScreenProps} from '../../../navigationTypes'
import {type ChatMessageWithState} from '../../../state/chat/domain'
import isNoteChatOrigin from '../../../state/chat/utils/isNoteChatOrigin'
import {useTranslation} from '../../../utils/localization/I18nProvider'
import {useTrustedFriendsText} from '../../../utils/localization/useTrustedFriendsText'
import {tradePlanEnabledAtom} from '../../../utils/preferences'
import {chatMolecule} from '../atoms'
import {useOpenCommonFriends} from '../utils/useOpenCommonFriends'
import VexlbotActionCard from './VexlbotMessageItem/components/VexlbotActionCard'

export function VexlBotRequestHelp({
  message,
}: {
  message: ChatMessageWithState
}): React.ReactElement | null {
  const {t} = useTranslation()
  const navigation =
    useNavigation<RootStackScreenProps<'ChatDetail'>['navigation']>()
  const {
    chatAtom,
    trustedConnectionsCountAtom,
    publicKeyPemBase64Atom,
    chatStateAtom,
    canBeRerequestedAtom,
  } = useMolecule(chatMolecule)
  const trustedFriendsText = useTrustedFriendsText(
    useAtomValue(trustedConnectionsCountAtom)
  )
  const chat = useAtomValue(chatAtom)
  const inboxKey = useAtomValue(publicKeyPemBase64Atom)
  const canBeRerequested = useAtomValue(canBeRerequestedAtom)
  const chatState = useAtomValue(chatStateAtom)
  const isTradePlanEnabled = useAtomValue(tradePlanEnabledAtom)

  const handleOfferDetailsPress = useCallback(() => {
    navigation.navigate('ChatOfferDetail', {
      inboxKey,
      otherSideKey: chat.otherSide.publicKey,
    })
  }, [chat.otherSide.publicKey, inboxKey, navigation])

  const handleNoteDetailPress = useCallback(() => {
    navigation.navigate('ChatNoteDetail', {
      inboxKey,
      otherSideKey: chat.otherSide.publicKey,
    })
  }, [chat.otherSide.publicKey, inboxKey, navigation])

  const handleCommonFriendsPress = useOpenCommonFriends()

  const isNoteChat = isNoteChatOrigin(chat.origin)

  if (
    message.message.messageType === 'APPROVE_MESSAGING' &&
    chatState === 'chatOpen'
  ) {
    if (isNoteChat) {
      return (
        <VexlbotActionCard
          mt="$2"
          managedHidingId={message.message.uuid}
          title={t('notifications.APPROVE_MESSAGING.title')}
          description={t('notifications.APPROVE_MESSAGING.body')}
        />
      )
    }

    if (isTradePlanEnabled) {
      return (
        <VexlbotActionCard
          mt="$2"
          managedHidingId={message.message.uuid}
          description={t('tradePlan.chatOpened')}
        />
      )
    }

    return (
      <VexlbotActionCard
        mt="$2"
        managedHidingId={message.message.uuid}
        description={t('messages.vexlBot.chatOpened')}
      >
        <Button
          f={1}
          variant="secondary"
          size="medium"
          icon={Checklist}
          onPress={() => {
            navigation.navigate('TradeChecklistFlow', {
              screen: 'AgreeOnTradeDetails',
              chatId: chat.id,
              inboxKey,
            })
          }}
        >
          {t('vexlbot.openTradeChecklist')}
        </Button>
      </VexlbotActionCard>
    )
  }

  if (chatState === 'chatOpen') return null
  if (chatState === 'requestedByMe') return null

  if (message.message.messageType === 'REQUEST_MESSAGING') {
    if (message.state === 'received') {
      const isMyNoteChat = chat.origin.type === 'myNote'

      // Other side sent the request messaging
      return (
        <VexlbotActionCard
          title={t('messages.vexlBot.welcomeToTheTradeChat.title')}
          description={
            isMyNoteChat
              ? t(
                  trustedFriendsText
                    ? 'notes.chat.welcomeReceiverDescriptionWithTrusted'
                    : 'notes.chat.welcomeReceiverDescription'
                )
              : t(
                  trustedFriendsText
                    ? 'messages.vexlBot.welcomeToTheTradeChat.receiverDescriptionWithTrusted'
                    : 'messages.vexlBot.welcomeToTheTradeChat.receiverDescription'
                )
          }
        >
          <XStack gap="$3">
            <Button
              f={1}
              variant="secondary"
              size="medium"
              onPress={
                isMyNoteChat ? handleNoteDetailPress : handleOfferDetailsPress
              }
            >
              {isMyNoteChat
                ? t('notes.chat.noteDetail')
                : t('common.offerDetails')}
            </Button>

            <Button
              f={1}
              variant="secondary"
              size="medium"
              onPress={handleCommonFriendsPress}
            >
              {t('common.commonFriends')}
            </Button>
          </XStack>
        </VexlbotActionCard>
      )
    } else {
      const description = t(
        'messages.vexlBot.welcomeToTheTradeChat.senderDescriptionFirst'
      )
      const rerequestIn = canBeRerequested.canBeRerequested
        ? t(
            'messages.vexlBot.welcomeToTheTradeChat.senderDescriptionRerequestTimeout'
          )
        : null
      // I sent the request
      return (
        <VexlbotActionCard
          title={t('messages.vexlBot.welcomeToTheTradeChat.title')}
          description={`${description}${rerequestIn ? ` ${rerequestIn}` : ''}`}
        />
      )
    }
  }

  return null
}
