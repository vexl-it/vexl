import {type LanguageCode} from '@vexl-next/domain/src/utility/LanguageCode.brand'
import {
  appLocaleCatalogs,
  dev,
  type PluralTranslationKey,
  type TranslationKey,
} from '@vexl-next/localization/src/translations'
import {map} from 'effect/Record'
import {createInstance, type TOptions} from 'i18next'
import {formatInteger, normalizeFormattingLocale} from './formatting'

export const devCatalogLanguage = 'en_dev'

type TranslationOptions = TOptions & Record<string, unknown>

export type TFunction = <K extends TranslationKey>(
  key: K,
  ...args: K extends PluralTranslationKey
    ? [options: TranslationOptions & {count: number}]
    : [options?: TranslationOptions]
) => string

export function createTranslate(
  language: LanguageCode | typeof devCatalogLanguage
): TFunction {
  const i18n = createInstance({
    resources: {
      ...map(appLocaleCatalogs, (catalog) => ({translation: catalog})),
      [devCatalogLanguage]: {translation: dev},
    },
    lng: language,
    fallbackLng: 'en',
    keySeparator: false,
    nsSeparator: false,
    returnNull: false,
    interpolation: {escapeValue: false},
  })
  void i18n.init()

  const locale = normalizeFormattingLocale(language)

  return (key, ...[options]) => {
    if (options === undefined) return i18n.t(key)
    if (options.count === undefined) return i18n.t(key, key, options)

    // `count` has to stay numeric to select the plural form, `replace` only
    // changes what gets interpolated.
    return i18n.t(key, key, {
      ...options,
      replace: {...options, count: formatInteger(options.count, locale)},
    })
  }
}
