import {LegalPage, legalPageMetadata} from '@/src/views/legal/LegalPage'
import {legalPages} from '@/src/views/legal/legalPages'
import {type Metadata} from 'next'
import React from 'react'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = legalPageMetadata(legalPages.privacy)

export default async function PrivacyPolicy(): Promise<React.JSX.Element> {
  return <LegalPage kind="privacy" />
}
