import {useFocusEffect} from '@react-navigation/native'
import {createNativeStackNavigator} from '@react-navigation/native-stack'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useCallback} from 'react'
import {
  type RootStackScreenProps,
  type TradeChecklistStackParamsList,
} from '../../navigationTypes'
import * as fromChatAtoms from '../../state/tradeChecklist/atoms/fromChatAtoms'
import {
  areThereUpdatesToBeSentAtom,
  updatesToBeSentAtom,
} from '../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import usePreventDiscardChangesWithConfirmation from '../../utils/usePreventDiscardChangesWithConfirmation'
import {askAreYouSureAndClearUpdatesToBeSentActionAtom} from './atoms/updatesToBeSentAtom'
import AgreeOnTradeDetailsScreen from './components/AgreeOnTradeDetailsScreen'
import CalculateAmountScreen from './components/CalculateAmountFlow/components/CalculateAmountScreen'
import ConfirmAmountScreen from './components/CalculateAmountFlow/components/ConfirmAmountScreen'
import PremiumOrDiscountScreen from './components/CalculateAmountFlow/components/PremiumOrDiscountScreen'
import AddTimeOptionsScreen from './components/DateAndTimeFlow/components/AddTimeOptionsScreen'
import ChooseAvailableDaysScreen from './components/DateAndTimeFlow/components/ChooseAvailableDaysScreen'
import PickDateFromSuggestionsScreen from './components/DateAndTimeFlow/components/PickDateFromSuggestionsScreen'
import PickTimeFromSuggestions from './components/DateAndTimeFlow/components/PickTimeFromSuggestions'
import ExchangeDetailsScreen from './components/ExchangeDetailsFlow/ExchangeDetailsScreen'
import FriendCheckScreen from './components/FriendCheckFlow/FriendCheckScreen'
import LocationMapPreview from './components/MeetingLocation/components/LocationMapPreview'
import LocationMapSelect from './components/MeetingLocation/components/LocationMapSelect'
import LocationSearch from './components/MeetingLocation/components/LocationSearch'
import NetworkScreen from './components/NetworkFlow/components/NetworkScreen'

const StackNavigator =
  createNativeStackNavigator<TradeChecklistStackParamsList>()

type Props = RootStackScreenProps<'TradeChecklistFlow'>

export default function TradeChecklistFlow({
  route: {
    params: {chatId, inboxKey},
  },
}: Props): React.ReactElement | null {
  const activeChat = useAtomValue(fromChatAtoms.checklistChatIdsAtom)
  const setParentChat = useSetAtom(fromChatAtoms.setParentChatActionAtom)
  const draft = useAtomValue(updatesToBeSentAtom)
  const hasDraft = useAtomValue(areThereUpdatesToBeSentAtom)
  const isActiveChat =
    activeChat?.chatId === chatId && activeChat.inboxKey === inboxKey
  const askAreYouSureAndClearUpdatesToBeSent = useSetAtom(
    askAreYouSureAndClearUpdatesToBeSentActionAtom
  )

  const confirmLeave = useCallback(
    async () => await askAreYouSureAndClearUpdatesToBeSent(activeChat, draft)(),
    [activeChat, askAreYouSureAndClearUpdatesToBeSent, draft]
  )

  usePreventDiscardChangesWithConfirmation({
    enabled: isActiveChat && hasDraft,
    confirmLeave,
  })

  useFocusEffect(
    useCallback(() => {
      setParentChat({chatId, inboxKey})
    }, [chatId, inboxKey, setParentChat])
  )

  if (!isActiveChat) return null

  return (
    <>
      <StackNavigator.Navigator
        screenOptions={{headerShown: false}}
        initialRouteName="AgreeOnTradeDetails"
      >
        <StackNavigator.Screen
          name="AgreeOnTradeDetails"
          component={AgreeOnTradeDetailsScreen}
        />
        <StackNavigator.Screen
          name="ExchangeDetails"
          component={ExchangeDetailsScreen}
        />
        <StackNavigator.Screen
          name="FriendCheck"
          component={FriendCheckScreen}
        />
        <StackNavigator.Screen
          name="ChooseAvailableDays"
          component={ChooseAvailableDaysScreen}
        />
        <StackNavigator.Screen
          name="AddTimeOptions"
          component={AddTimeOptionsScreen}
        />
        <StackNavigator.Screen
          name="PickDateFromSuggestions"
          component={PickDateFromSuggestionsScreen}
        />
        <StackNavigator.Screen
          name="PickTimeFromSuggestions"
          component={PickTimeFromSuggestions}
        />

        <StackNavigator.Screen
          name="CalculateAmount"
          component={CalculateAmountScreen}
        />
        <StackNavigator.Screen
          name="ConfirmAmount"
          component={ConfirmAmountScreen}
        />
        <StackNavigator.Screen
          name="PremiumOrDiscount"
          component={PremiumOrDiscountScreen}
        />
        <StackNavigator.Screen name="Network" component={NetworkScreen} />
        <StackNavigator.Screen
          name="LocationSearch"
          component={LocationSearch}
        />
        <StackNavigator.Screen
          name="LocationMapPreview"
          component={LocationMapPreview}
        />
        <StackNavigator.Screen
          name="LocationMapSelect"
          component={LocationMapSelect}
        />
      </StackNavigator.Navigator>
    </>
  )
}
