import {Typography, YStack} from '@vexl-next/ui'
import React from 'react'
import {useTranslation} from '../../utils/localization/I18nProvider'
import {TradePlanIntroAnimation} from './TradePlanIntroAnimation'

export function TradePlanIntroContent(): React.JSX.Element {
  const {t} = useTranslation()

  return (
    <YStack gap="$4" width="100%">
      <TradePlanIntroAnimation />
      <Typography
        variant="paragraphSmall"
        color="$foregroundSecondary"
        alignSelf="stretch"
        width="100%"
      >
        {t('tradePlan.intro.description')}
      </Typography>
      <Typography
        variant="micro"
        color="$foregroundSecondary"
        alignSelf="stretch"
        width="100%"
      >
        {t('tradePlan.intro.settingsHint')}
      </Typography>
    </YStack>
  )
}
