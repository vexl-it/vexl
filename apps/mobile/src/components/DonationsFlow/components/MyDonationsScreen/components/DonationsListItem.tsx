import {useNavigation} from '@react-navigation/native'
import {Circle, Typography, XStack, YStack} from '@vexl-next/ui'
import {useAtomValue, useSetAtom} from 'jotai'
import {DateTime} from 'luxon'
import React from 'react'
import {styled} from 'tamagui'
import {type DonationsFlowScreenProps} from '../../../../../navigationTypes'
import {type MyDonation} from '../../../../../state/donations/domain'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {formatDateTime} from '../../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../../utils/localization/formattingLocaleAtom'
import {localizedPriceActionAtom} from '../../../../../utils/localization/localizedNumbersAtoms'
import {donationTitle, timestampToDateTime} from '../../../utils'
import {DonationStatusTag} from '../../DonationStatusTag'

const CardFrame = styled(YStack, {
  name: 'DonationListItem',
  gap: '$0.5',
  pressStyle: {
    opacity: 0.7,
  },
})

const HeaderFrame = styled(YStack, {
  name: 'DonationListItemHeader',
  backgroundColor: '$backgroundTertiary',
  padding: '$4',
  borderTopLeftRadius: '$5',
  borderTopRightRadius: '$5',
  borderBottomLeftRadius: '$2',
  borderBottomRightRadius: '$2',
})

const ContentFrame = styled(YStack, {
  name: 'DonationListItemContent',
  backgroundColor: '$backgroundSecondary',
  padding: '$4',
  borderTopLeftRadius: '$2',
  borderTopRightRadius: '$2',
  borderBottomLeftRadius: '$5',
  borderBottomRightRadius: '$5',
  overflow: 'hidden',
})

function expiresInText({
  expirationTime,
  t,
}: {
  readonly expirationTime: number
  readonly t: ReturnType<typeof useTranslation>['t']
}): string | undefined {
  const expirationDateTime = timestampToDateTime(expirationTime)
  const expiresInMinutes = Math.ceil(
    expirationDateTime.diff(DateTime.now(), 'minutes').minutes
  )

  if (expiresInMinutes <= 0) return undefined

  if (expiresInMinutes >= 60 * 24) {
    return t('donations.expiresInDays', {
      count: Math.ceil(expiresInMinutes / (60 * 24)),
    })
  }

  if (expiresInMinutes >= 60) {
    return t('donations.expiresInHours', {
      count: Math.ceil(expiresInMinutes / 60),
    })
  }

  return t('donations.expiresInMinutes', {count: expiresInMinutes})
}

function DonationsListItem({
  donation,
}: {
  readonly donation: MyDonation
}): React.ReactElement {
  const navigation =
    useNavigation<DonationsFlowScreenProps<'MyDonations'>['navigation']>()
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const expiresIn = expiresInText({
    expirationTime: donation.expirationTime,
    t,
  })

  const localizedFiatAmount = useSetAtom(localizedPriceActionAtom)({
    number: donation.fiatAmount,
    currency: 'EUR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
  const createdAt = formatDateTime(
    timestampToDateTime(donation.createdTime).toMillis(),
    locale
  )
  const shouldShowExpiry = donation.status === 'New' && !!expiresIn

  return (
    <CardFrame
      onPress={() => {
        navigation.navigate('DonationDetails', {
          invoiceId: donation.invoiceId,
        })
      }}
    >
      <HeaderFrame gap="$2">
        <XStack alignItems="flex-start" justifyContent="space-between" gap="$3">
          <Typography
            variant="descriptionBold"
            color="$foregroundPrimary"
            numberOfLines={1}
            flexShrink={1}
          >
            {donationTitle({paymentMethod: donation.paymentMethod, t})}
          </Typography>
          <DonationStatusTag status={donation.status} />
        </XStack>
        <XStack alignItems="center" gap="$2" flexShrink={1}>
          <Typography
            variant="micro"
            color="$foregroundSecondary"
            numberOfLines={1}
            flexShrink={1}
          >
            {createdAt}
          </Typography>
          {shouldShowExpiry ? (
            <>
              <Circle size="$2" backgroundColor="$foregroundSecondary" />
              <Typography
                variant="micro"
                color="$foregroundSecondary"
                numberOfLines={1}
                flexShrink={1}
              >
                {expiresIn}
              </Typography>
            </>
          ) : null}
        </XStack>
      </HeaderFrame>
      <ContentFrame>
        <Typography variant="tabSmall" color="$foregroundPrimary">
          {localizedFiatAmount}
        </Typography>
      </ContentFrame>
    </CardFrame>
  )
}

export default DonationsListItem
