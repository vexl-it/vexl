import {BackofficeLayout} from '@/src/components/BackofficeLayout'

export default function LegalDocumentsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <BackofficeLayout section="legalDocuments">{children}</BackofficeLayout>
  )
}
