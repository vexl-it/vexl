import {appLocaleCatalogs} from '@vexl-next/localization/src/translations'
import {atom, getDefaultStore, useAtomValue} from 'jotai'
import {isStaging} from '../environment'
import {
  appLanguageFromPreferencesAtom,
  currentAppLanguageAtom,
} from '../preferences'
import {devAppLanguage} from './appLanguage'
import {type FormattingLocale} from './formatting'
import {formattingLocaleAtom} from './formattingLocaleAtom'
import {createTranslate, devCatalogLanguage, type TFunction} from './translate'

export type {TFunction}

export const supportedTranslations = appLocaleCatalogs

export interface TranslationContext {
  t: TFunction
  isEnglish: () => boolean
}

const i18nLanguageAtom = atom((get) => {
  const preference = get(appLanguageFromPreferencesAtom)
  const useDevCatalog =
    preference === devAppLanguage || (preference === undefined && isStaging)
  return useDevCatalog ? devCatalogLanguage : get(currentAppLanguageAtom)
})

// Deriving the translate function (instead of swapping it from an effect) keeps
// translations in sync with the language from the very first render.
const translateAtom = atom((get) => createTranslate(get(i18nLanguageAtom)))
export const showDevLabelsAtom = atom(false)
const translationKeyAsText: TFunction = (key, ..._options): string => key

export const translationAtom = atom((get): TranslationContext => {
  const translate = get(translateAtom)
  return {
    t: get(showDevLabelsAtom) ? translationKeyAsText : translate,
    isEnglish: (): boolean => translate('localeName') === 'en',
  }
})

export function useTranslation(): TranslationContext {
  return useAtomValue(translationAtom)
}

export function getCurrentLocale(): FormattingLocale {
  return getDefaultStore().get(formattingLocaleAtom)
}
