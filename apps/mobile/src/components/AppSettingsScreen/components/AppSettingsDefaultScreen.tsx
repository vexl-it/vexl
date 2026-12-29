import {
  Checklist,
  ChevronLeft,
  DuoToneContrastTheme,
  EuroCurrency,
  InfoCircle,
  Language,
  Menu,
  MenuItem,
  NavigationBar,
  PeopleUsers,
  Screen,
  ScreenCaptureShot,
  Switch,
  YStack,
} from '@vexl-next/ui'
import React from 'react'
import {type AppSettingsStackScreenProps} from '../../../navigationTypes'
import {
  analyticsBlogPostUrl,
  analyticsOptInAtom,
} from '../../../utils/analytics'
import {askAboutErrorsAtom} from '../../../utils/diagnostics/prompt'
import {useTranslation} from '../../../utils/localization/I18nProvider'
import openUrl from '../../../utils/openUrl'
import {tradePlanEnabledAtom} from '../../../utils/preferences'
import useSafeGoBack from '../../../utils/useSafeGoBack'
import {allowScreenshotsAtom} from '../atoms'

function AppSettingsDefaultScreen({
  navigation,
}: AppSettingsStackScreenProps<'AppSettingsDefault'>): React.ReactElement {
  const {t} = useTranslation()
  const goBack = useSafeGoBack()

  return (
    <Screen
      scrollable
      navigationBar={
        <NavigationBar
          style="back"
          title={t('appSettings.title')}
          leftAction={{
            icon: ChevronLeft,
            onPress: goBack,
          }}
        />
      }
    >
      <YStack gap="$5">
        <MenuItem
          label={t('appSettings.changeLanguage')}
          icon={Language}
          onPress={() => {
            navigation.navigate('AppSettingsLanguage')
          }}
        />
        <MenuItem
          label={t('appSettings.changeCurrency')}
          icon={EuroCurrency}
          onPress={() => {
            navigation.navigate('AppSettingsCurrency')
          }}
        />
        <MenuItem
          label={t('appSettings.appearanceTitle')}
          icon={DuoToneContrastTheme}
          onPress={() => {
            navigation.navigate('AppSettingsAppearance')
          }}
        />
        <MenuItem
          label={t('appSettings.allowScreencapture')}
          icon={ScreenCaptureShot}
          showChevron={false}
          tag={<Switch valueAtom={allowScreenshotsAtom} />}
        />
        <MenuItem
          label={t('tradePlan.setting')}
          icon={Checklist}
          showChevron={false}
          tag={<Switch valueAtom={tradePlanEnabledAtom} />}
        />
        <Menu>
          <MenuItem
            label={t('appSettings.usageStatistics')}
            icon={PeopleUsers}
            showChevron={false}
            tag={<Switch valueAtom={analyticsOptInAtom} />}
          />
          <MenuItem
            label={t('appSettings.usageStatisticsLink')}
            icon={InfoCircle}
            onPress={openUrl(analyticsBlogPostUrl)}
          />
        </Menu>
        <MenuItem
          label={t('diagnostics.ask')}
          icon={InfoCircle}
          showChevron={false}
          tag={<Switch valueAtom={askAboutErrorsAtom} />}
        />
      </YStack>
    </Screen>
  )
}

export default AppSettingsDefaultScreen
