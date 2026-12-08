import {resolveLocale, type LocaleParams} from '@/src/pageParams'
import {LegalPage, legalPageMetadata} from '@/src/views/legal/LegalPage'
import {type Metadata} from 'next'
import React from 'react'

export const dynamic = 'force-dynamic'

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  return legalPageMetadata('privacy', await resolveLocale(props))
}

export default async function PrivacyPolicy(
  props: LocaleParams
): Promise<React.JSX.Element> {
  return <LegalPage kind="privacy" locale={await resolveLocale(props)} />
}
