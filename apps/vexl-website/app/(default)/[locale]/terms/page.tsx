import {resolveLocale, type LocaleParams} from '@/src/pageParams'
import {LegalPage, legalPageMetadata} from '@/src/views/legal/LegalPage'
import {type Metadata} from 'next'
import React from 'react'

export const dynamic = 'force-dynamic'

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  return legalPageMetadata('terms', await resolveLocale(props))
}

export default async function Terms(
  props: LocaleParams
): Promise<React.JSX.Element> {
  return <LegalPage kind="terms" locale={await resolveLocale(props)} />
}
