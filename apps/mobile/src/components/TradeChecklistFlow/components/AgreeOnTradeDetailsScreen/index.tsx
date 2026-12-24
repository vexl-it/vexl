import {Button, NavigationBar, XmarkCancelClose} from '@vexl-next/ui'
import {useAtomValue, useStore} from 'jotai'
import React, {useCallback} from 'react'
import {ScrollView} from 'react-native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {Stack} from 'tamagui'
import {type TradeChecklistStackScreenProps} from '../../../../navigationTypes'
import * as fromChatAtoms from '../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {areThereUpdatesToBeSentAtom} from '../../../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import {useTranslation} from '../../../../utils/localization/I18nProvider'
import {useSubmitTradeChecklistAndReturnToChat} from '../../useTradeChecklistExitNavigation'
import OnlineOrInPersonTrade from './components/OnlineOrInPersonTrade'

type Props = TradeChecklistStackScreenProps<'AgreeOnTradeDetails'>

function AgreeOnTradeDetailsScreen({navigation}: Props): React.ReactElement {
  const {t} = useTranslation()
  const safeInsets = useSafeAreaInsets()
  const areThereUpdatesToBeSent = useAtomValue(areThereUpdatesToBeSentAtom)
  const submitAndReturnToChat = useSubmitTradeChecklistAndReturnToChat()
  const store = useStore()

  const closeChecklist = useCallback(() => {
    navigation.popTo(
      'ChatDetail',
      store.get(fromChatAtoms.chatWithMessagesKeys)
    )
  }, [navigation, store])

  return (
    <Stack f={1} mt={safeInsets.top} mb={safeInsets.bottom} pt="$4">
      <NavigationBar
        style="back"
        rightActions={[
          {
            icon: XmarkCancelClose,
            onPress: closeChecklist,
          },
        ]}
      />
      <Stack m="$5" f={1}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{paddingBottom: 24}}
        >
          <OnlineOrInPersonTrade />
        </ScrollView>
        <Stack pt="$4">
          <Button
            disabled={!areThereUpdatesToBeSent}
            size="large"
            variant="primary"
            onPress={submitAndReturnToChat}
          >
            {t('common.send')}
          </Button>
        </Stack>
      </Stack>
    </Stack>
  )
}

export default AgreeOnTradeDetailsScreen
