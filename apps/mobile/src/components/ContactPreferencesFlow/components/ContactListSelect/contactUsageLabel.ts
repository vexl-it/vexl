import {
  formatInteger,
  type FormattingLocale,
} from '../../../../utils/localization/formatting'
import {type TFunction} from '../../../../utils/localization/translate'

export function contactUsageLabel(
  {used, total}: {readonly used: number; readonly total: number},
  t: TFunction,
  locale: FormattingLocale
): string {
  return used < total
    ? t('contactPreferences.usage.using', {
        used: formatInteger(used, locale),
        count: total,
      })
    : t('contactPreferences.usage.usingAll', {count: total})
}
