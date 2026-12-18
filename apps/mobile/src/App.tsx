import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native'
import {useVexlTheme} from '@vexl-next/ui'
import {NavigationBar} from 'expo-navigation-bar'
import {StatusBar} from 'expo-status-bar'
import React from 'react'
import {Platform} from 'react-native'
import {GestureHandlerRootView} from 'react-native-gesture-handler'
import {KeyboardProvider} from 'react-native-keyboard-controller'
import {SafeAreaProvider} from 'react-native-safe-area-context'
import {useTheme} from 'tamagui'
import AnimatedSplashScreen from './AnimatedSplashScreen'
import BadgeCountManager from './components/BadgeCountManager'
import DiagnosticDialog from './components/DiagnosticDialog'
import DisableLogBoxForTests from './components/DisableLogBoxForTests'
import ErrorAlert from './components/ErrorAlert'
import {OverlayInfoScreen} from './components/FullscreenWarningScreen'
import {GlobalDialog} from './components/GlobalDialog'
import LoadingOverlayProvider from './components/LoadingOverlayProvider'
import PreventScreenshots from './components/PreventScreenshots'
import RootNavigation from './components/RootNavigation'
import ToastNotification from './components/ToastNotification'
import UploadingOfferProgressModal from './components/UploadingOfferProgressModal'
import {UserFeedbackDialog} from './components/UserFeedback/UserFeedbackDialog'
import {useSyncNseBridge} from './state/notifications/nseBridge/useSyncNseBridge'
import {useRefreshUserOnAnalyticsConsentChange} from './state/refreshUserOnAnalyticsConsentChange'
import {useSetRelativeDateFormatting} from './state/useSetRelativeDateFormatting'
import ThemeProvider from './utils/ThemeProvider'
import {useFlushAnalyticsOnBackground} from './utils/analytics/useFlushAnalyticsOnBackground'
import {saveFatalError} from './utils/diagnostics/capture'
import {useInAppLoadingTasks} from './utils/inAppLoadingTasks/useInAppLoadingTasks'
import {setLastTimeAppWasRunningToNow} from './utils/lastTimeAppWasRunning'
import {navigationRef} from './utils/navigation'
import {useRegisterNseChatPreviewCategory} from './utils/notifications/nseEnrichedNotifications'
import {useAppState} from './utils/useAppState'

function App(): React.ReactElement {
  const theme = useTheme()
  const {resolvedTheme} = useVexlTheme()
  const isDarkTheme = resolvedTheme === 'dark'
  const navigationTheme = isDarkTheme ? DarkTheme : DefaultTheme

  useAppState(setLastTimeAppWasRunningToNow)
  useFlushAnalyticsOnBackground()

  useSetRelativeDateFormatting()
  useInAppLoadingTasks()
  useRefreshUserOnAnalyticsConsentChange()
  useSyncNseBridge()
  useRegisterNseChatPreviewCategory()

  return (
    <SafeAreaProvider>
      <KeyboardProvider
        navigationBarTranslucent={Platform.OS === 'android'}
        statusBarTranslucent={Platform.OS === 'android'}
      >
        <BadgeCountManager />
        <PreventScreenshots />
        <DisableLogBoxForTests />
        <AppStatusBar />
        <NavigationContainer
          ref={navigationRef}
          theme={{
            ...navigationTheme,
            dark: isDarkTheme,
            colors: {
              ...navigationTheme.colors,
              primary: theme.background?.get(),
              background: theme.backgroundPrimary.get(),
              text: theme.color?.get(),
            },
            fonts: {
              regular: {
                fontFamily: 'TTSatoshi400',
                fontWeight: '400',
              },
              medium: {
                fontFamily: 'TTSatoshi500',
                fontWeight: '500',
              },
              bold: {
                fontFamily: 'TTSatoshi600',
                fontWeight: '600',
              },
              heavy: {
                fontFamily: 'TTSatoshi700',
                fontWeight: '700',
              },
            },
          }}
        >
          <LoadingOverlayProvider>
            <OverlayInfoScreen>
              <GestureHandlerRootView
                style={{
                  flex: 1,
                  backgroundColor: theme.backgroundPrimary.get(),
                }}
              >
                <RootNavigation />
                {/* <InAppLoadingTasksIndicator /> */}
              </GestureHandlerRootView>
            </OverlayInfoScreen>
            <UploadingOfferProgressModal />
          </LoadingOverlayProvider>
          <GlobalDialog />
          <DiagnosticDialog />
          <UserFeedbackDialog />
          <ErrorAlert />
          <ToastNotification />
        </NavigationContainer>
      </KeyboardProvider>
    </SafeAreaProvider>
  )
}

const AppStatusBar = (): React.ReactElement => {
  const {resolvedTheme} = useVexlTheme()
  const isDarkTheme = resolvedTheme === 'dark'
  const navigationBarStyle = isDarkTheme ? 'dark' : 'light'

  React.useEffect(() => {
    if (Platform.OS !== 'android') return

    NavigationBar.setStyle(navigationBarStyle)
  }, [navigationBarStyle])

  return <StatusBar style={isDarkTheme ? 'light' : 'dark'} />
}

// React can send uncaught render and effect errors straight to native,
// bypassing ErrorUtils. Preserve the JS positions before propagating the crash.
export default class AppRoot extends React.Component {
  componentDidCatch(error: Error): never {
    saveFatalError(error)
    throw error
  }

  render(): React.ReactElement {
    return (
      <ThemeProvider>
        <AnimatedSplashScreen>
          <App />
        </AnimatedSplashScreen>
      </ThemeProvider>
    )
  }
}
