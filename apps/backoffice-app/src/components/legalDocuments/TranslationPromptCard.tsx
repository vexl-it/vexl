'use client'

import {Alert, Badge, Card, CopyButton, Textarea} from '@/src/components/ui'
import {
  buildTranslationPrompt,
  hasBlankEnglishDocument,
  TRANSLATION_OUTPUT_PATH,
  translationTargetLocales,
  type LegalDocumentsDraft,
} from '@/src/services/legalDocuments'
import {Array} from 'effect'
import {useMemo} from 'react'

export function TranslationPromptCard({
  draft,
}: {
  readonly draft: LegalDocumentsDraft
}) {
  const blankEnglish = hasBlankEnglishDocument(draft)
  const locales = useMemo(() => translationTargetLocales(draft), [draft])
  const prompt = useMemo(
    () => (blankEnglish ? '' : buildTranslationPrompt(draft)),
    [blankEnglish, draft]
  )

  return (
    <Card
      title="Translation prompt"
      description="Paste into an AI coding agent to translate the updated English documents and save the JSON for upload."
      actions={
        blankEnglish ? undefined : (
          <CopyButton value={prompt} label="Copy prompt" variant="primary" />
        )
      }
    >
      {blankEnglish ? (
        <Alert tone="warning">
          Fill in all three English documents before copying the translation
          prompt.
        </Alert>
      ) : (
        <div className="space-y-3">
          <div className="text-sm">
            <p className="mb-1.5 font-semibold text-ink">
              Target locales ({locales.length})
            </p>
            <div className="flex flex-wrap gap-1">
              {Array.map(locales, (locale) => (
                <Badge key={locale}>{locale}</Badge>
              ))}
            </div>
          </div>
          <p className="text-xs text-ink-muted">
            Writes uploadable JSON to{' '}
            <code className="font-mono text-ink">
              {TRANSLATION_OUTPUT_PATH}
            </code>
            .
          </p>
          <Textarea
            aria-label="Translation prompt"
            readOnly
            rows={6}
            className="font-mono text-xs"
            value={prompt}
            onFocus={(event) => {
              event.currentTarget.select()
            }}
          />
        </div>
      )}
    </Card>
  )
}
