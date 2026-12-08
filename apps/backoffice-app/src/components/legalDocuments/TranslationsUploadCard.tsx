'use client'

import {
  Alert,
  Button,
  Card,
  FileButton,
  Textarea,
  UploadIcon,
} from '@/src/components/ui'
import {
  parseTranslationsUpload,
  sortedLocales,
  type TranslationsUpload,
} from '@/src/services/legalDocuments'
import {Array, Either} from 'effect'
import {useState} from 'react'

const EXAMPLE = `{
  "de": {
    "termsOfUse": "# Nutzungsbedingungen\\n…",
    "privacyPolicy": "# Datenschutzerklärung\\n…",
    "childSafety": "# Kinderschutzrichtlinie\\n…",
    "banner": {"title": "Optional: translated banner title"}
  },
  "cs": {"banner": {"title": "Banner only, the documents stay as they are"}}
}`

type Outcome =
  | {readonly type: 'errors'; readonly errors: readonly string[]}
  | {readonly type: 'applied'; readonly locales: readonly string[]}

export function TranslationsUploadCard({
  disabled,
  onApply,
}: {
  readonly disabled: boolean
  readonly onApply: (upload: TranslationsUpload) => void
}) {
  const [json, setJson] = useState('')
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  const apply = (text: string) => {
    Either.match(parseTranslationsUpload(text), {
      onLeft: (errors) => {
        setOutcome({type: 'errors', errors})
      },
      onRight: (upload) => {
        onApply(upload)
        setJson('')
        setOutcome({type: 'applied', locales: sortedLocales(upload)})
      },
    })
  }

  const applyFile = async (file: File) => {
    const text = await file.text()
    setJson(text)
    apply(text)
  }

  return (
    <Card
      title="Upload translations"
      description="Replaces the texts of the listed locales in the draft. Publish to make them live."
      actions={
        <FileButton
          accept=".json,application/json"
          size="sm"
          icon={<UploadIcon />}
          onFiles={(files) => {
            Array.forEach(files, (file) => {
              void applyFile(file)
            })
          }}
        >
          Choose file
        </FileButton>
      }
    >
      <div className="space-y-3">
        <Textarea
          aria-label="Translations JSON"
          rows={6}
          className="font-mono text-xs"
          placeholder={EXAMPLE}
          value={json}
          onChange={(event) => {
            setJson(event.target.value)
            setOutcome(null)
          }}
        />
        {outcome?.type === 'errors' ? (
          <Alert tone="error" title="Nothing was applied">
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {Array.map(outcome.errors, (error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </Alert>
        ) : outcome?.type === 'applied' ? (
          <Alert tone="success">
            Applied {Array.join(outcome.locales, ', ')} to the draft.
          </Alert>
        ) : null}
        <Button
          disabled={disabled || json.trim() === ''}
          onClick={() => {
            apply(json)
          }}
        >
          Apply to draft
        </Button>
      </div>
    </Card>
  )
}
