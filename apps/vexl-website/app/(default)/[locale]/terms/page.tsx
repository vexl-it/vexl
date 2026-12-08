import {LegalPage, legalPageMetadata} from '@/src/views/legal/LegalPage'
import {type Metadata} from 'next'
import React from 'react'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = legalPageMetadata('terms')

export default async function Terms(): Promise<React.JSX.Element> {
  return <LegalPage kind="terms" />
}
