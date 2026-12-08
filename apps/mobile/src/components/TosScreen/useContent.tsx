import {type LegalDocumentType} from '@vexl-next/domain/src/general/legalDocuments'
import {Array} from 'effect'
import {useMemo} from 'react'
import {useTranslation} from '../../utils/localization/I18nProvider'

export type TabType = LegalDocumentType

const tabOrder: readonly TabType[] = [
  'termsOfUse',
  'privacyPolicy',
  'childSafety',
]

export interface TosTab {
  readonly title: string
  readonly type: TabType
}

export default function useContent(): TosTab[] {
  const {t} = useTranslation()

  return useMemo(() => {
    const titles: Record<TabType, string> = {
      termsOfUse: t('termsOfUse.termsOfUse'),
      privacyPolicy: t('termsOfUse.privacyPolicy'),
      childSafety: t('termsOfUse.childSafety'),
    }

    return Array.map(tabOrder, (type) => ({
      type,
      title: titles[type],
    }))
  }, [t])
}
