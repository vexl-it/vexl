import {Effect} from 'effect'
import {atom} from 'jotai'
import React from 'react'
import {globalDialogAtom} from '../../../components/GlobalDialog'
import {TradePlanIntroContent} from '../../../components/TradePlanIntro/TradePlanIntroContent'
import {translationAtom} from '../../../utils/localization/I18nProvider'
import {
  showTradePlanIntroAtom,
  tradePlanEnabledAtom,
} from '../../../utils/preferences'

export const showTradePlanIntroIfNeededActionAtom = atom(null, (get, set) => {
  if (!get(showTradePlanIntroAtom) || get(tradePlanEnabledAtom)) {
    return Effect.succeed(false)
  }

  const {t} = get(translationAtom)

  set(showTradePlanIntroAtom, false)

  return Effect.gen(function* () {
    const enabled = yield* set(globalDialogAtom, {
      title: t('tradePlan.intro.title'),
      positiveButtonText: t('tradePlan.intro.turnOn'),
      negativeButtonText: t('tradePlan.intro.notNow'),
      children: React.createElement(TradePlanIntroContent),
    })

    set(tradePlanEnabledAtom, enabled)

    return true
  })
})
