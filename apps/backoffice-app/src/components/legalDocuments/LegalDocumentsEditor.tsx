'use client'

import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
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
  changedDocuments,
  changedLocales,
  differsFromLatest,
  DOCUMENT_NAMES,
  DOCUMENT_TYPES,
  documentNames,
  draftFromLatest,
  draftText,
  EDITED_LOCALES,
  LOCALE_NAMES,
  setNotifyAbout,
  staleTranslations,
  toVersionInput,
  type EditedLocale,
  type LegalDocumentsDraft,
} from '@/src/services/legalDocuments'
import {
  type LegalDocumentsVersion,
  type LegalDocumentsVersionInput,
  type LegalDocumentType,
} from '@vexl-next/domain/src/general/legalDocuments'
import {Array, Either, Option, pipe, Record} from 'effect'
import {useState, type ClipboardEvent} from 'react'
import {LegalDocumentPreview} from './LegalDocumentPreview'
import {htmlToLegalMarkdown} from './legalMarkdown'
import {TranslationsUploadCard} from './TranslationsUploadCard'

type Mode = 'write' | 'preview'

const LOCALE_OPTIONS = Array.map(EDITED_LOCALES, (locale) => ({
  value: locale,
  label: LOCALE_NAMES[locale],
}))

const MODE_OPTIONS: ReadonlyArray<SegmentedOption<Mode>> = [
  {value: 'write', label: 'Write'},
  {value: 'preview', label: 'Preview'},
]

const pasteAsMarkdown = (
  event: ClipboardEvent<HTMLTextAreaElement>,
  onChange: (text: string) => void
): void => {
  const html = event.clipboardData.getData('text/html')
  if (html === '') return

  event.preventDefault()
  const textarea = event.currentTarget
  textarea.setRangeText(
    htmlToLegalMarkdown(html),
    textarea.selectionStart,
    textarea.selectionEnd,
    'end'
  )
  onChange(textarea.value)
}

function PublishCard({
  draft,
  latest,
  dirty,
  publishing,
  error,
  setNotify,
  onPublish,
  onDiscard,
}: {
  readonly draft: LegalDocumentsDraft
  readonly latest: Option.Option<LegalDocumentsVersion>
  readonly dirty: boolean
  readonly publishing: boolean
  readonly error: string | null
  readonly setNotify: (type: LegalDocumentType, notify: boolean) => void
  readonly onPublish: () => void
  readonly onDiscard: () => void
}) {
  const changed = Option.map(latest, (version) =>
    changedLocales(draft, version)
  )
  const changedTypes = changedDocuments(draft, latest)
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
        <div className="space-y-3">
          <p className="text-sm text-ink-muted">
            Users see a banner in the app naming the documents you tick. Leave
            them off for typo fixes.
          </p>
          {Array.map(DOCUMENT_TYPES, (type) => {
            const checked = Array.contains(draft.notifyAbout, type)
            return (
              <Checkbox
                key={type}
                label={`Notify users that the ${DOCUMENT_NAMES[type].toLowerCase()} changed`}
                description={
                  checked && !Array.contains(changedTypes, type) ? (
                    <span className="text-warning-ink">
                      Its text is the same as in the current version.
                    </span>
                  ) : undefined
                }
                checked={checked}
                onChange={(event) => {
                  setNotify(type, event.target.checked)
                }}
              />
            )
          })}
        </div>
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
  const [locale, setLocale] = useState<EditedLocale>('en')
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
        [locale]: {...current.documents[locale], [type]: text},
      },
    }))
  }

  const setSummary = (target: EditedLocale, summary: string) => {
    setDraft((current) => ({
      ...current,
      changesSummary: {...current.changesSummary, [target]: summary},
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
      message: Array.isNonEmptyReadonlyArray(draft.notifyAbout)
        ? `It goes live in the app and on the website right away, and users see a banner that the ${documentNames(draft.notifyAbout)} changed.`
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

  const otherSummaryLocales = pipe(
    Record.keys(draft.changesSummary),
    Array.filter((one) => !Array.contains(EDITED_LOCALES, one))
  )

  return (
    <div
      inert={publishing}
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]"
    >
      <div className="min-w-0 space-y-6">
        <Card
          title="Documents"
          description="Markdown. Text pasted from Google Docs or Word keeps its formatting; paste with ⌘⇧V to skip that. Other locales come from translation uploads."
          actions={
            <>
              <SegmentedControl
                label="Language"
                value={locale}
                onChange={setLocale}
                options={LOCALE_OPTIONS}
              />
              <SegmentedControl
                label="Mode"
                value={mode}
                onChange={setMode}
                options={MODE_OPTIONS}
              />
            </>
          }
        >
          <div className="space-y-5">
            {Array.map(DOCUMENT_TYPES, (type) => (
              <Field
                key={type}
                label={
                  <span className="inline-flex items-center gap-2">
                    {DOCUMENT_NAMES[type]}
                    {differsFromLatest(draft, latest, locale, type) ? (
                      <Badge tone="accent">Changed</Badge>
                    ) : null}
                  </span>
                }
              >
                {mode === 'preview' ? (
                  <div className="max-h-[70vh] overflow-y-auto rounded-control border border-line px-4 py-3">
                    <LegalDocumentPreview
                      markdown={draftText(draft, locale, type)}
                    />
                  </div>
                ) : (
                  <Textarea
                    rows={14}
                    className="font-mono text-xs"
                    value={draftText(draft, locale, type)}
                    onChange={(event) => {
                      setText(type, event.target.value)
                    }}
                    onPaste={(event) => {
                      pasteAsMarkdown(event, (text) => {
                        setText(type, text)
                      })
                    }}
                  />
                )}
              </Field>
            ))}
          </div>
        </Card>
        <Card
          title="What changed"
          description="Optional. Shown in the app's update banner when users are notified. Add links as [text](https://example.com)."
        >
          <div className="space-y-4">
            {Array.map(EDITED_LOCALES, (target) => (
              <Field key={target} label={LOCALE_NAMES[target]}>
                <Textarea
                  rows={3}
                  value={Option.getOrElse(
                    Record.get(draft.changesSummary, target),
                    () => ''
                  )}
                  onChange={(event) => {
                    setSummary(target, event.target.value)
                  }}
                />
              </Field>
            ))}
            {Array.isNonEmptyReadonlyArray(otherSummaryLocales) ? (
              <p className="text-xs text-ink-muted">
                Also uploaded for {Array.join(otherSummaryLocales, ', ')}.
              </p>
            ) : null}
          </div>
        </Card>
      </div>
      <aside className="min-w-0 space-y-6">
        <PublishCard
          draft={draft}
          latest={latest}
          dirty={dirty}
          publishing={publishing}
          error={error}
          setNotify={(type, notify) => {
            setDraft((current) => setNotifyAbout(current, type, notify))
          }}
          onPublish={() => {
            void handlePublish()
          }}
          onDiscard={() => {
            setDraft(initialDraft)
            setError(null)
          }}
        />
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
