import {Stack, UsageMeter} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/dist/react'
import {useAtomValue} from 'jotai'
import React from 'react'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {formattingLocaleAtom} from '../../../../../utils/localization/formattingLocaleAtom'
import {contactSelectMolecule} from '../atom'
import {contactUsageLabel} from '../contactUsageLabel'
import BulkSelectionButton from './BulkSelectionButton'

export default function ContactUsageMeter({
  onReviewUnused,
}: {
  readonly onReviewUnused: () => void
}): React.JSX.Element {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const {contactUsageAtom, canReviewUnusedContactsAtom} = useMolecule(
    contactSelectMolecule
  )
  const usage = useAtomValue(contactUsageAtom)
  const canReviewUnusedContacts = useAtomValue(canReviewUnusedContactsAtom)
  return (
    <Stack bg="$backgroundPrimary" py="$4">
      <UsageMeter
        used={usage.used}
        total={usage.total}
        label={contactUsageLabel(usage, t, locale)}
        action={<BulkSelectionButton />}
        link={
          canReviewUnusedContacts
            ? {
                label: t('contactPreferences.usage.reviewUnused'),
                onPress: onReviewUnused,
              }
            : undefined
        }
      />
    </Stack>
  )
}
