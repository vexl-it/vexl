import {
  Button,
  FilterTag,
  InfoCircle,
  Loader,
  NavigationBar,
  Screen,
  Stack,
  Typography,
  useTheme,
  XmarkCancelClose,
  XStack,
  YStack,
} from '@vexl-next/ui'
import React, {useEffect, useRef, useState} from 'react'
import {ScrollView, StyleSheet, type ScrollViewInstance} from 'react-native'
import MarkdownDisplay from 'react-native-markdown-display'
import {type RootStackScreenProps} from '../../navigationTypes'
import {useTranslation} from '../../utils/localization/I18nProvider'
import openUrl from '../../utils/openUrl'
import useSafeGoBack from '../../utils/useSafeGoBack'
import FaqsRedirect from './components/FaqsRedirect'
import useContent, {type TabType} from './useContent'
import useLegalDocuments from './useLegalDocuments'

const TOS_LINK = 'https://vexl.it/terms-privacy'

type Props = RootStackScreenProps<'TermsAndConditions'>

interface NoticeAction {
  readonly label: string
  readonly onPress: () => void
}

function Notice({
  actions,
  children,
}: {
  readonly actions: readonly NoticeAction[]
  readonly children: string
}): React.ReactElement {
  const theme = useTheme()

  return (
    <YStack
      backgroundColor="$backgroundSecondary"
      borderRadius="$4"
      gap="$4"
      p="$4"
    >
      <XStack alignItems="center" gap="$4">
        <InfoCircle color={theme.foregroundSecondary.get()} size={18} />
        <Typography color="$foregroundSecondary" flex={1} variant="description">
          {children}
        </Typography>
      </XStack>
      {actions.map(({label, onPress}) => (
        <Button key={label} onPress={onPress} size="medium" variant="secondary">
          {label}
        </Button>
      ))}
    </YStack>
  )
}

function Markdown({children}: {readonly children: string}): React.ReactElement {
  const theme = useTheme()

  return (
    <MarkdownDisplay
      // Remote images would leak the reader's IP address to their host.
      rules={{image: () => null}}
      style={{
        body: {
          color: theme.foregroundSecondary.get(),
          fontFamily: 'TTSatoshi500',
          fontSize: 16,
          lineHeight: 22,
        },
        heading1: {
          color: theme.foregroundPrimary.get(),
          fontFamily: 'TTSatoshi600',
          fontSize: 24,
          lineHeight: 32,
        },
        heading2: {
          color: theme.foregroundPrimary.get(),
          fontFamily: 'TTSatoshi600',
          fontSize: 20,
          lineHeight: 28,
          marginTop: 40,
        },
        heading3: {
          color: theme.foregroundPrimary.get(),
          fontFamily: 'TTSatoshi600',
          fontSize: 18,
          lineHeight: 24,
        },
        strong: {
          color: theme.foregroundPrimary.get(),
          fontFamily: 'TTSatoshi600',
          fontSize: 16,
        },
      }}
    >
      {children}
    </MarkdownDisplay>
  )
}

function TosScreen({route: {params}, navigation}: Props): React.ReactElement {
  const {t, isEnglish} = useTranslation()
  const content = useContent()
  const {state, retry} = useLegalDocuments()
  const safeGoBack = useSafeGoBack()
  const scrollViewRef = useRef<ScrollViewInstance>(null)
  const [activeTab, setActiveTab] = useState<TabType>(
    params?.activeTab ?? 'termsOfUse'
  )

  const onFaqsPress = (): void => {
    navigation.navigate('Faqs')
  }

  useEffect(() => {
    if (scrollViewRef.current) {
      scrollViewRef.current.scrollTo({x: 0, y: 0, animated: false})
    }
  }, [activeTab])

  return (
    <Screen
      navigationBar={
        <NavigationBar
          style="back"
          title={t('termsOfUse.termsOfUse')}
          rightActions={[{icon: XmarkCancelClose, onPress: safeGoBack}]}
        />
      }
    >
      <FaqsRedirect onPress={onFaqsPress} />
      <Stack height="$5" />
      <XStack alignItems="flex-start" flexWrap="wrap" gap="$2">
        {content.map((one) => (
          <FilterTag
            key={one.type}
            label={one.title}
            onPress={() => {
              setActiveTab(one.type)
            }}
            selected={activeTab === one.type}
          />
        ))}
      </XStack>
      <Stack height="$5" />
      <ScrollView
        ref={scrollViewRef}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.scrollContent}
      >
        {state.type === 'loading' ? (
          <Stack alignItems="center" p="$7">
            <Loader size="large" />
          </Stack>
        ) : state.type === 'failed' ? (
          <Notice
            actions={[
              {label: t('common.tryAgain'), onPress: retry},
              {label: t('termsOfUse.readOnWeb'), onPress: openUrl(TOS_LINK)},
            ]}
          >
            {t('termsOfUse.loadingError')}
          </Notice>
        ) : (
          <>
            {!isEnglish() && (
              <Notice
                actions={[
                  {label: t('common.continue'), onPress: openUrl(TOS_LINK)},
                ]}
              >
                {t('termsOfUse.cautiousNoticeAboutMachineTranslation')}
              </Notice>
            )}
            <Markdown>{state.documents[activeTab]}</Markdown>
          </>
        )}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: 24,
  },
})

export default TosScreen
