'use client'

import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  FormMessage,
  SegmentedControl,
  Textarea,
  useConfirm,
  type SegmentedOption,
} from '@/src/components/ui'
import {legalDocumentsErrorMessage} from '@/src/hooks/useLegalDocuments'
import {useWarnBeforeLeaving} from '@/src/hooks/useWarnBeforeLeaving'
import {
  applyTranslationsUpload,
  bannerText,
  changedLocales,
  differsFromLatest,
  DOCUMENT_NAMES,
  DOCUMENT_TYPES,
  draftFromLatest,
  draftText,
  needsTranslation,
  staleTranslations,
  toVersionInput,
  untranslatedBannerLocales,
  type LegalDocumentsDraft,
} from '@/src/services/legalDocuments'
import {
  type LegalDocumentsVersion,
  type LegalDocumentsVersionInput,
  type LegalDocumentType,
} from '@vexl-next/domain/src/general/legalDocuments'
import {Array, Either, Option} from 'effect'
import {useState, type ClipboardEvent} from 'react'
import {BannerCard} from './BannerCard'
import {LegalDocumentPreview} from './LegalDocumentPreview'
import {htmlToLegalMarkdown} from './legalMarkdown'
import {TranslationPromptCard} from './TranslationPromptCard'
import {TranslationsUploadCard} from './TranslationsUploadCard'

type Mode = 'write' | 'preview'

const MODE_OPTIONS: ReadonlyArray<SegmentedOption<Mode>> = [
  {value: 'write', label: 'Write'},
  {value: 'preview', label: 'Preview'},
]

// execCommand is deprecated, but it is the only insert the browser can undo.
// The browser pastes plain text if it fails.
const pasteAsMarkdown = (event: ClipboardEvent<HTMLTextAreaElement>): void => {
  const html = event.clipboardData.getData('text/html')
  if (
    html !== '' &&
    document.execCommand('insertText', false, htmlToLegalMarkdown(html))
  )
    event.preventDefault()
}

function PublishCard({
  draft,
  latest,
  dirty,
  publishing,
  error,
  onPublish,
  onDiscard,
}: {
  readonly draft: LegalDocumentsDraft
  readonly latest: Option.Option<LegalDocumentsVersion>
  readonly dirty: boolean
  readonly publishing: boolean
  readonly error: string | null
  readonly onPublish: () => void
  readonly onDiscard: () => void
}) {
  const changed = Option.map(latest, (version) =>
    changedLocales(draft, version)
  )
  const untranslatedBanner = untranslatedBannerLocales(draft)
  const stale = Option.match(latest, {
    onNone: () => [],
    onSome: (version) => staleTranslations(draft, version),
  })

  return (
    <Card title="Publish">
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">
          Publishing adds a new version of all documents in all locales.
          Published versions never change.
        </p>
        {Option.match(changed, {
          onNone: () => null,
          onSome: (locales) =>
            Array.isNonEmptyReadonlyArray(locales) ? (
              <div className="text-sm">
                <p className="mb-1.5 font-semibold text-ink">Changed locales</p>
                <div className="flex flex-wrap gap-1">
                  {Array.map(locales, (locale) => (
                    <Badge key={locale} tone="accent">
                      {locale}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-ink-muted">
                No document text changed yet.
              </p>
            ),
        })}
        {Array.isNonEmptyReadonlyArray(stale) ? (
          <Alert tone="warning" title="Translations may be out of date">
            <p>
              The English text changed, but these locales keep their previous
              text until new translations are uploaded:
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {Array.map(stale, ({type, locales}) => (
                <li key={type}>
                  {DOCUMENT_NAMES[type]}: {Array.join(locales, ', ')}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {Array.isNonEmptyReadonlyArray(untranslatedBanner) ? (
          <Alert tone="warning" title="Banner not translated">
            Users in {Array.join(untranslatedBanner, ', ')} see the banner in
            English until translations are uploaded.
          </Alert>
        ) : null}
        <FormMessage error={error} />
        <div className="grid gap-2">
          <Button variant="primary" loading={publishing} onClick={onPublish}>
            Publish new version
          </Button>
          {dirty ? (
            <Button disabled={publishing} onClick={onDiscard}>
              Discard changes
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  )
}

/** Edits the next version, starting from the latest one. */
export function LegalDocumentsEditor({
  latest,
  publish,
  onPublished,
}: {
  readonly latest: Option.Option<LegalDocumentsVersion>
  readonly publish: (
    input: LegalDocumentsVersionInput
  ) => Promise<LegalDocumentsVersion>
  readonly onPublished: (version: LegalDocumentsVersion) => void
}) {
  const [initialDraft] = useState(() => draftFromLatest(latest))
  const [draft, setDraft] = useState(initialDraft)
  const [mode, setMode] = useState<Mode>('write')
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const {confirm, dialog} = useConfirm()
  const dirty = draft !== initialDraft
  useWarnBeforeLeaving(dirty)

  const setText = (type: LegalDocumentType, text: string) => {
    setDraft((current) => ({
      ...current,
      documents: {
        ...current.documents,
        en: {...current.documents.en, [type]: text},
      },
    }))
  }

  const handlePublish = async () => {
    setError(null)
    const input = toVersionInput(draft)
    if (Either.isLeft(input)) {
      setError(input.left)
      return
    }
    const confirmed = await confirm({
      title: 'Publish a new version?',
      message: draft.showBanner
        ? `It goes live in the app and on the website right away, and users see the banner “${bannerText(draft, 'title', 'en').trim()}”.`
        : 'It goes live in the app and on the website right away, without telling users.',
      confirmLabel: 'Publish',
      tone: 'primary',
    })
    if (!confirmed) return

    setPublishing(true)
    try {
      onPublished(await publish(input.right))
    } catch (publishError) {
      setError(legalDocumentsErrorMessage(publishError))
    } finally {
      setPublishing(false)
    }
  }

  return (
    <div
      inert={publishing}
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]"
    >
      <div className="min-w-0 space-y-6">
        <Card
          title="Documents"
          description="English, in Markdown. Text pasted from Google Docs or Word keeps its formatting; paste with ⌘⇧V to skip that. Other locales come from translation uploads."
          actions={
            <SegmentedControl
              label="Mode"
              value={mode}
              onChange={setMode}
              options={MODE_OPTIONS}
            />
          }
        >
          <div className="space-y-5">
            {Array.map(DOCUMENT_TYPES, (type) => (
              <Field
                key={type}
                label={
                  <span className="inline-flex items-center gap-2">
                    {DOCUMENT_NAMES[type]}
                    {differsFromLatest(draft, latest, 'en', type) ? (
                      <Badge tone="accent">Changed</Badge>
                    ) : null}
                  </span>
                }
              >
                {mode === 'preview' ? (
                  <div className="max-h-[70vh] overflow-y-auto rounded-control border border-line px-4 py-3">
                    <LegalDocumentPreview
                      markdown={draftText(draft, 'en', type)}
                    />
                  </div>
                ) : null}
                {/* Stays mounted in Preview so switching back keeps undo history. */}
                <Textarea
                  hidden={mode === 'preview'}
                  rows={14}
                  className="font-mono text-xs"
                  value={draftText(draft, 'en', type)}
                  onChange={(event) => {
                    setText(type, event.target.value)
                  }}
                  onPaste={pasteAsMarkdown}
                />
              </Field>
            ))}
          </div>
        </Card>
        <BannerCard draft={draft} update={setDraft} />
      </div>
      <aside className="min-w-0 space-y-6">
        <PublishCard
          draft={draft}
          latest={latest}
          dirty={dirty}
          publishing={publishing}
          error={error}
          onPublish={() => {
            void handlePublish()
          }}
          onDiscard={() => {
            setDraft(initialDraft)
            setError(null)
          }}
        />
        {needsTranslation(draft, latest) ? (
          <TranslationPromptCard draft={draft} latest={latest} />
        ) : null}
        <TranslationsUploadCard
          disabled={publishing}
          onApply={(upload) => {
            setDraft((current) => applyTranslationsUpload(current, upload))
          }}
        />
      </aside>
      {dialog}
    </div>
  )
}
