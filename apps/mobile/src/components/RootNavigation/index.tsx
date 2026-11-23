import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
} from '@react-navigation/native-stack'
import {useAtomValue} from 'jotai'
import React, {memo} from 'react'
import {type RootStackParamsList} from '../../navigationTypes'
import {useManageTypingIndications} from '../../state/chat/atoms/typingIndication'
import {useShowLostPhoneNumbersNotice} from '../../state/phoneNumbers/lostPhoneNumbersNotice'
import {useIsUserLoggedIn} from '../../state/session'
import useHandleNotificationOpen from '../../state/useHandleNotificationOpen'
import {
  analyticsConsentAskedAtom,
  useReportAnalyticsOnForeground,
} from '../../utils/analytics'
import {useSetupBackgroundTask} from '../../utils/backgroundTask'
import {useHandleUniversalAndAppLinks} from '../../utils/deepLinks'
import {useBackgroundNotificationSocket} from '../../utils/notifications/backgroundNotificationSocket'
import {useHideInnactivityReminderNotificationsOnResume} from '../../utils/notifications/chatNotifications'
import {useSyncConversationShortcuts} from '../../utils/notifications/conversationShortcuts'
import {useConsumeNotificationStream} from '../../utils/notifications/useConsumeNotificationStream'
import {showTextDebugButtonAtom} from '../../utils/preferences'
import AccountBackupScreen from '../AccountBackupScreen'
import AccountBackupPinScreen from '../AccountBackupScreen/AccountBackupPinScreen'
import AccountScreen from '../AccountScreen'
import AnalyticsConsent from '../AnalyticsConsent'
import AppLogsScreen from '../AppLogsScreen'
import AppSettingsScreen from '../AppSettingsScreen'
import CRUDOfferFlow from '../CRUDOfferFlow'
import OfferExpirationDateScreen from '../CRUDOfferFlow/components/OfferExpirationDateScreen'
import OfferLocationRadiusScreen from '../CRUDOfferFlow/components/OfferLocationRadiusScreen'
import OfferLocationSearchScreen from '../CRUDOfferFlow/components/OfferLocationSearchScreen'
import {ChangeCurrencyScreen} from '../ChangeCurrency'
import ChatDetailScreen from '../ChatDetailScreen'
import ChatImagePreviewScreen from '../ChatDetailScreen/ChatImagePreviewScreen'
import ChatInfoJsonDebugScreen from '../ChatDetailScreen/ChatInfoJsonDebugScreen'
import ChatInfoScreen from '../ChatDetailScreen/ChatInfoScreen'
import ChatNoteDetailScreen from '../ChatDetailScreen/ChatNoteDetailScreen'
import ChatReceivedMessagesDebugScreen from '../ChatDetailScreen/ChatReceivedMessagesDebugScreen'
import DeclineChatRequestScreen from '../ChatDetailScreen/DeclineChatRequestScreen'
import ChatOfferDetailScreen from '../ChatDetailScreen/OfferDetailScreen'
import ChatSearchScreen from '../ChatSearchScreen'
import ChatTagsScreen from '../ChatTagsScreen'
import ClubDetail from '../ClubDetail'
import {ScanClubAdmissionQrCodeScreen} from '../ClubDetail/components/ScanClubAdmissionQrCodeScreen'
import {ClubOffersScreen} from '../ClubOffersScreen'
import CommonFriendsScreen from '../CommonFriends/CommonFriendsScreen'
import ContactPreferencesFlow from '../ContactPreferencesFlow'
import CreateNoteScreen from '../CreateNoteScreen'
import DebugScreen from '../DebugScreen'
import DevTranslationFloatingButton from '../DevTranslationFloatingButtons'
import DonationsFlow from '../DonationsFlow'
import EditIdentityScreen from '../EditIdentityScreen'
import EditOfferFieldScreen from '../EditOfferFieldScreen'
import EditProfileScreen from '../EditProfileScreen'
import FaqsScreen from '../FaqScreen'
import FilterOffersScreen from '../FilterOffersScreen'
import FilterLocationRadiusScreen from '../FilterOffersScreen/components/FilterLocationRadiusScreen'
import FilterLocationSearchScreen from '../FilterOffersScreen/components/FilterLocationSearchScreen'
import GoldenAvatarAnimation, {
  showGoldenAvatarAnimationAtom,
} from '../GoldenAvatar'
import InsideScreen from '../InsideRouter'
import JoinClubFlow from '../JoinClubFlow'
import LoginFlow from '../LoginFlow'
import MapViewScreen from '../MapViewScreen'
import MyOfferDetailScreen from '../MyOfferDetailScreen'
import NoteDetailScreen from '../NoteDetailScreen'
import NotificationSettingsScreen from '../NotificationSettingsScreen'
import NotificationsScreen from '../NotificationsScreen'
import OfferDetailScreen from '../OfferDetailScreen'
import PostLoginFlow from '../PostLoginFlow'
import ScanQrCodeScreen from '../ScanQrCodeScreen'
import SendMessageScreen from '../SendMessageScreen'
import SendMessageToNoteScreen from '../SendMessageToNoteScreen'
import ShareProfileScreen from '../ShareProfileScreen'
import TaskRegistryOverviewScreen from '../TaskRegistryOverviewScreen'
import TodoScreen from '../TodoScreen'
import TosScreen from '../TosScreen'
import TradeCalculatorRouter from '../TradeCalculatorRouter'
import TradeChecklistFlow from '../TradeChecklistFlow'
import VexlOnlyContactsScreen from '../VexlOnlyContactsScreen'
import WhatAreClubsScreen from '../WhatAreClubsScreen'
import {useHandlePostLoginFlowRedirect} from './utils'

const Stack = createNativeStackNavigator<RootStackParamsList>()

const slideFromBottomCardOptions: NativeStackNavigationOptions = {
  animation: 'slide_from_bottom',
  presentation: 'card',
}

const slideFromBottomContainedModalOptions: NativeStackNavigationOptions = {
  animation: 'slide_from_bottom',
  presentation: 'containedTransparentModal',
}

function LoggedInHookGroup(): null {
  // Notifications
  useHandleNotificationOpen()
  useHideInnactivityReminderNotificationsOnResume()
  useSyncConversationShortcuts()
  useSetupBackgroundTask()
  useConsumeNotificationStream()
  useBackgroundNotificationSocket()

  // navigation
  useHandlePostLoginFlowRedirect()
  useHandleUniversalAndAppLinks()

  useManageTypingIndications()

  useReportAnalyticsOnForeground()
  useShowLostPhoneNumbersNotice()

  return null
}

const LoggedInHookGroupMemoized = memo(LoggedInHookGroup)

function AnalyticsConsentScreen(): React.ReactElement {
  return <AnalyticsConsent />
}

function RootNavigation(): React.ReactElement {
  const isLoggedIn = useIsUserLoggedIn()
  const analyticsConsentAsked = useAtomValue(analyticsConsentAskedAtom)
  const showTextDebugButton = useAtomValue(showTextDebugButtonAtom)
  const showGoldenAvatarAnimation = useAtomValue(showGoldenAvatarAnimationAtom)

  return (
    <>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          presentation: 'card',
        }}
      >
        {!isLoggedIn ? (
          <Stack.Screen name="LoginFlow" component={LoginFlow} />
        ) : !analyticsConsentAsked ? (
          <Stack.Screen
            name="AnalyticsConsent"
            component={AnalyticsConsentScreen}
          />
        ) : (
          <Stack.Group>
            <Stack.Screen name="InsideTabs" component={InsideScreen} />
            <Stack.Screen name="TodoScreen" component={TodoScreen} />
            <Stack.Screen name="PostLoginFlow" component={PostLoginFlow} />
            <Stack.Screen name="OfferDetail" component={OfferDetailScreen} />
            <Stack.Screen
              name="MyOfferDetail"
              component={MyOfferDetailScreen}
            />
            <Stack.Screen
              name="EditOfferField"
              component={EditOfferFieldScreen}
            />
            <Stack.Screen name="SendMessage" component={SendMessageScreen} />
            <Stack.Screen name="CreateNote" component={CreateNoteScreen} />
            <Stack.Screen name="NoteDetail" component={NoteDetailScreen} />
            <Stack.Screen
              name="SendMessageToNote"
              component={SendMessageToNoteScreen}
            />
            <Stack.Screen name="CRUDOfferFlow" component={CRUDOfferFlow} />
            <Stack.Screen
              name="OfferExpirationDate"
              component={OfferExpirationDateScreen}
            />
            <Stack.Screen
              name="OfferLocationSearch"
              component={OfferLocationSearchScreen}
            />
            <Stack.Screen
              name="OfferLocationRadius"
              component={OfferLocationRadiusScreen}
            />
            <Stack.Screen
              name="FilterLocationSearch"
              component={FilterLocationSearchScreen}
            />
            <Stack.Screen
              name="FilterLocationRadius"
              component={FilterLocationRadiusScreen}
            />
            <Stack.Screen name="FilterOffers" component={FilterOffersScreen} />
            <Stack.Screen
              name="ChangeCurrency"
              component={ChangeCurrencyScreen}
            />
            <Stack.Screen name="MapView" component={MapViewScreen} />
            <Stack.Screen name="AppLogs" component={AppLogsScreen} />
            <Stack.Screen name="ChatDetail" component={ChatDetailScreen} />
            <Stack.Screen
              name="DeclineChatRequest"
              component={DeclineChatRequestScreen}
            />
            <Stack.Screen
              name="ChatImagePreview"
              options={{
                animation: 'slide_from_bottom',
                presentation: 'modal',
              }}
              component={ChatImagePreviewScreen}
            />
            <Stack.Screen
              name="ChatInfo"
              options={slideFromBottomCardOptions}
              component={ChatInfoScreen}
            />
            <Stack.Screen
              name="ChatOfferDetail"
              options={slideFromBottomCardOptions}
              component={ChatOfferDetailScreen}
            />
            <Stack.Screen
              name="ChatNoteDetail"
              options={slideFromBottomCardOptions}
              component={ChatNoteDetailScreen}
            />
            <Stack.Screen
              name="ChatReceivedMessagesDebug"
              options={slideFromBottomCardOptions}
              component={ChatReceivedMessagesDebugScreen}
            />
            <Stack.Screen
              name="ChatInfoJsonDebug"
              options={slideFromBottomCardOptions}
              component={ChatInfoJsonDebugScreen}
            />
            <Stack.Screen name="ChatSearch" component={ChatSearchScreen} />
            <Stack.Screen name="ChatTags" component={ChatTagsScreen} />
            <Stack.Screen
              name="CommonFriends"
              options={slideFromBottomCardOptions}
              component={CommonFriendsScreen}
            />
            <Stack.Screen name="ClubDetail" component={ClubDetail} />
            <Stack.Screen
              name="ScanClubAdmissionQrCode"
              component={ScanClubAdmissionQrCodeScreen}
              options={slideFromBottomCardOptions}
            />
            <Stack.Screen name="ClubOffers" component={ClubOffersScreen} />
            <Stack.Screen name="WhatAreClubs" component={WhatAreClubsScreen} />
            <Stack.Screen
              name="ContactPreferences"
              component={ContactPreferencesFlow}
            />
            <Stack.Screen
              name="VexlOnlyContacts"
              component={VexlOnlyContactsScreen}
            />
            <Stack.Screen
              name="AccountBackup"
              component={AccountBackupScreen}
            />
            <Stack.Screen
              name="AccountBackupPin"
              component={AccountBackupPinScreen}
            />
            <Stack.Screen name="DonationsFlow" component={DonationsFlow} />
            {/* <Stack.Screen
              name="NotificationPermissionsMissing"
              component={NotificationPermissionsScreen}
            /> */}
            <Stack.Screen
              name="TradeCalculatorFlow"
              component={TradeCalculatorRouter}
            />
            <Stack.Screen
              name="TradeChecklistFlow"
              options={slideFromBottomContainedModalOptions}
              component={TradeChecklistFlow}
            />
            <Stack.Screen name="JoinClubFlow" component={JoinClubFlow} />
            <Stack.Screen name="Account" component={AccountScreen} />
            <Stack.Screen
              name="ScanQrCode"
              component={ScanQrCodeScreen}
              options={slideFromBottomCardOptions}
            />
            <Stack.Screen name="AppSettings" component={AppSettingsScreen} />
            <Stack.Screen name="ShareProfile" component={ShareProfileScreen} />
            <Stack.Screen name="EditProfile" component={EditProfileScreen} />
            <Stack.Screen name="EditIdentity" component={EditIdentityScreen} />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
            />
          </Stack.Group>
        )}
        <Stack.Screen
          name="NotificationSettings"
          component={NotificationSettingsScreen}
        />
        <Stack.Screen
          name="TermsAndConditions"
          component={TosScreen}
          options={slideFromBottomCardOptions}
        />
        <Stack.Screen
          name="Faqs"
          component={FaqsScreen}
          options={slideFromBottomCardOptions}
        />
        <Stack.Screen name="DebugScreen" component={DebugScreen} />
        <Stack.Screen
          name="TaskRegistryOverview"
          component={TaskRegistryOverviewScreen}
        />
      </Stack.Navigator>
      {!!showTextDebugButton && <DevTranslationFloatingButton />}
      {!!isLoggedIn && !!analyticsConsentAsked && <LoggedInHookGroupMemoized />}
      {!!isLoggedIn && !!showGoldenAvatarAnimation && <GoldenAvatarAnimation />}
    </>
  )
}

export default RootNavigation
