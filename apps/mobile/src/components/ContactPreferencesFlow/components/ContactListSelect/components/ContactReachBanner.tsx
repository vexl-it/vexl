import {BannerCarousel, Stack} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/dist/react'
import {Array, Option} from 'effect'
import {useAtom, useAtomValue} from 'jotai'
import React, {useState} from 'react'
import {sessionCountryPrefixAtom} from '../../../../../api'
import {reachNumberAtom} from '../../../../../state/connections/atom/connectionStateAtom'
import {offersToSeeInMarketplaceAtom} from '../../../../../state/marketplace/atoms/offersToSeeInMarketplace'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {contactSelectMolecule} from '../atom'
import {
  getActiveReachBannerPage,
  getCountryForPrefix,
  getReachBannerPages,
} from '../reachBannerPages'
import ReachBannerPageContent from './ReachBannerPageContent'

export default function ContactReachBanner(): React.JSX.Element {
  const {t} = useTranslation()
  const {regionalOfferCountAtom, chosenReachBannerPageAtom} = useMolecule(
    contactSelectMolecule
  )
  const reach = useAtomValue(reachNumberAtom)
  const offersSeen = useAtomValue(offersToSeeInMarketplaceAtom).length
  const prefix = useAtomValue(sessionCountryPrefixAtom)
  const countryOffers = useAtomValue(regionalOfferCountAtom)
  const country = Option.isSome(prefix)
    ? getCountryForPrefix(prefix.value)
    : undefined
  const [openingReach] = useState(reach)
  const pages = getReachBannerPages({
    reach: openingReach,
    countryOffers,
    offersSeen,
  })
  const [chosenPage, setChosenPage] = useAtom(chosenReachBannerPageAtom)
  const activePage = getActiveReachBannerPage({
    reach: openingReach,
    pages,
    chosenPage,
  })

  return (
    <Stack pb="$4">
      <BannerCarousel
        activeKey={activePage}
        onActiveKeyChange={(key) => {
          const page = Array.findFirst(pages, (candidate) => candidate === key)
          if (Option.isSome(page)) setChosenPage(page.value)
        }}
        pages={Array.map(pages, (page) => ({
          key: page,
          label: t(
            page === 'offers'
              ? 'contactPreferences.reachBanner.offersLabelRegion'
              : page === 'network'
                ? 'contactPreferences.reachBanner.networkTitle'
                : 'account.reachStats.title'
          ),
          content: (
            <ReachBannerPageContent
              page={page}
              country={country}
              countryOffers={countryOffers}
              offersSeen={offersSeen}
              reach={reach}
            />
          ),
        }))}
      />
    </Stack>
  )
}
