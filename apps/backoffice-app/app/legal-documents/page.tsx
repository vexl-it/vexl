'use client'

import {LegalDocumentsEditor} from '@/src/components/legalDocuments/LegalDocumentsEditor'
import {
  CurrentVersionCard,
  VersionHistory,
} from '@/src/components/legalDocuments/VersionHistory'
import {
  Alert,
  Button,
  Page,
  PageHeader,
  StatusMessage,
} from '@/src/components/ui'
import {useLegalDocuments} from '@/src/hooks/useLegalDocuments'
import {formatDateTime} from '@/src/services/format'
import {Array, Option} from 'effect'
import {useState} from 'react'

export default function LegalDocumentsPage() {
  const {versions, loadError, load, publish} = useLegalDocuments()
  const [success, setSuccess] = useState<string | null>(null)

  if (loadError !== null)
    return (
      <Page>
        <PageHeader title="Legal documents" />
        <Alert
          tone="error"
          title="Could not load the legal documents"
          action={
            <Button size="sm" onClick={load}>
              Retry
            </Button>
          }
        >
          {loadError}
        </Alert>
      </Page>
    )

  if (versions === null) return <StatusMessage loading>Loading…</StatusMessage>

  const latest = Array.head(versions)

  return (
    <Page>
      <PageHeader
        title="Legal documents"
        description="Terms of use, privacy policy and child safety policy shown in the Vexl app and on the website. Edit English and Czech here and upload the other locales as translations."
      />
      {success ? <Alert tone="success">{success}</Alert> : null}
      {Option.match(latest, {
        onNone: () => (
          <Alert tone="warning">
            Nothing is published yet. The first version needs English and Czech
            texts.
          </Alert>
        ),
        onSome: (version) => <CurrentVersionCard version={version} />,
      })}
      <LegalDocumentsEditor
        key={Option.match(latest, {onNone: () => '', onSome: ({id}) => id})}
        latest={latest}
        publish={publish}
        onPublished={(version) => {
          setSuccess(
            `Published a new version on ${formatDateTime(version.publishedAt)}.`
          )
        }}
      />
      {Array.isNonEmptyReadonlyArray(versions) ? (
        <VersionHistory versions={versions} />
      ) : null}
    </Page>
  )
}
