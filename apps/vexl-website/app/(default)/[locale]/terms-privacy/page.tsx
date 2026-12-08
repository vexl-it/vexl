import {LegalIndexPage, legalPageMetadata} from '@/src/views/legal/LegalPage'
import {legalIndexPage} from '@/src/views/legal/legalPages'
import {type Metadata} from 'next'
import React from 'react'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = legalPageMetadata(legalIndexPage)

export default function TermsPrivacy(): React.JSX.Element {
  return <LegalIndexPage />
}
