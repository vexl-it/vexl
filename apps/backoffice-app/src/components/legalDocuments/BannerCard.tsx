'use client'

import {Card, Checkbox, Field, Input, Textarea} from '@/src/components/ui'
import {
  BANNER_FIELD_NAMES,
  bannerText,
  setBannerLink,
  setBannerText,
  type BannerButtonField,
  type BannerTextField,
  type LegalDocumentsDraft,
} from '@/src/services/legalDocuments'
import {Array, pipe, Record} from 'effect'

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

  const buttonFields = (field: BannerButtonField) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field
        label={`${BANNER_FIELD_NAMES[field]} text`}
        hint={hintWithTranslations(draft, field, 'Leave empty to hide it.')}
      >
        <Input {...textInput(field)} />
      </Field>
      <Field
        label={`${BANNER_FIELD_NAMES[field]} link`}
        hint="Optional. Without a link it only closes the banner."
      >
        <Input
          type="url"
          placeholder="https://"
          value={draft.banner.links[field]}
          onChange={(event) => {
            update((current) =>
              setBannerLink(current, field, event.target.value)
            )
          }}
        />
      </Field>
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
