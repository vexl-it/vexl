'use client'

import {Card, Checkbox, Field, Input, Textarea} from '@/src/components/ui'
import {
  BANNER_FIELD_NAMES,
  bannerText,
  DOCUMENT_NAMES,
  DOCUMENT_TYPES,
  setBannerLink,
  setBannerText,
  type BannerButtonField,
  type BannerTextField,
  type LegalDocumentsDraft,
} from '@/src/services/legalDocuments'
import {legalDocumentAppLink} from '@vexl-next/domain/src/general/legalDocuments'
import {Array, Option, pipe, Record} from 'effect'

const hintWithTranslations = (
  draft: LegalDocumentsDraft,
  field: BannerTextField,
  hint: string
): string => {
  const locales = pipe(
    Record.keys(draft.banner.texts[field]),
    Array.filter((locale) => locale !== 'en')
  )
  return Array.isNonEmptyReadonlyArray(locales)
    ? `${hint} Translated for ${Array.join(locales, ', ')}.`.trim()
    : hint
}

export function BannerCard({
  draft,
  update,
}: {
  readonly draft: LegalDocumentsDraft
  readonly update: (
    change: (current: LegalDocumentsDraft) => LegalDocumentsDraft
  ) => void
}) {
  const textInput = (field: BannerTextField) => ({
    value: bannerText(draft, field, 'en'),
    onChange: (event: {readonly target: {readonly value: string}}) => {
      update((current) => setBannerText(current, field, event.target.value))
    },
  })

  const setLink = (field: BannerButtonField, link: string) => {
    update((current) => setBannerLink(current, field, link))
  }

  const linkHint = (field: BannerButtonField): string =>
    Option.match(
      Array.findFirst(
        DOCUMENT_TYPES,
        (type) => legalDocumentAppLink(type) === draft.banner.links[field]
      ),
      {
        onNone: () =>
          'Optional: a website or a screen in the app. Without a link it only closes the banner.',
        onSome: (type) =>
          `Opens the ${DOCUMENT_NAMES[type].toLowerCase()} in the app.`,
      }
    )

  const buttonFields = (field: BannerButtonField) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field
        label={`${BANNER_FIELD_NAMES[field]} text`}
        hint={hintWithTranslations(draft, field, 'Leave empty to hide it.')}
      >
        <Input {...textInput(field)} />
      </Field>
      <div>
        <Field
          label={`${BANNER_FIELD_NAMES[field]} link`}
          hint={linkHint(field)}
        >
          <Input
            type="url"
            placeholder="https://"
            value={draft.banner.links[field]}
            onChange={(event) => {
              setLink(field, event.target.value)
            }}
          />
        </Field>
        <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-ink-muted">
          Open in the app:
          {Array.map(DOCUMENT_TYPES, (type) => (
            <button
              key={type}
              type="button"
              className="font-semibold text-ink hover:underline"
              onClick={() => {
                setLink(field, legalDocumentAppLink(type))
              }}
            >
              {DOCUMENT_NAMES[type]}
            </button>
          ))}
        </p>
      </div>
    </div>
  )

  return (
    <Card
      title="App banner"
      description="Tells app users the documents changed. Pressing a button opens its link and closes the banner. Editing an English text drops its translations until new ones are uploaded."
    >
      <div className="space-y-4">
        <Checkbox
          label="Show the banner in the app"
          description="Leave it off for typo fixes."
          checked={draft.showBanner}
          onChange={(event) => {
            const showBanner = event.target.checked
            update((current) => ({...current, showBanner}))
          }}
        />
        {draft.showBanner ? (
          <>
            <Field
              label="Title"
              hint={hintWithTranslations(draft, 'title', '')}
            >
              <Input {...textInput('title')} />
            </Field>
            <Field
              label="Description"
              hint={hintWithTranslations(
                draft,
                'description',
                'Add links as [text](https://example.com).'
              )}
            >
              <Textarea rows={3} {...textInput('description')} />
            </Field>
            {buttonFields('leftButton')}
            {buttonFields('rightButton')}
          </>
        ) : null}
      </div>
    </Card>
  )
}
