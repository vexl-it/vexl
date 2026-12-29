import {useNavigation} from '@react-navigation/native'
import {type AmountData} from '@vexl-next/domain/src/general/tradeChecklist'
import {useMolecule} from 'bunshi/react'
import {useStore} from 'jotai'
import {type RootStackScreenProps} from '../../../../navigationTypes'
import {type DraftPlace} from '../../../../state/tradePlan/draft'
import {chatMolecule} from '../../atoms'
import {tradePlanMolecule} from './molecule'

/** Screens of the trade checklist that also fill in my plan. */
export function usePlanPickers(): {
  openMap: (around?: DraftPlace) => void
  showOnMap: (place: DraftPlace) => void
  openCalculator: (amountData: AmountData | undefined) => void
} {
  const navigation =
    useNavigation<RootStackScreenProps<'ChatDetail'>['navigation']>()
  const store = useStore()
  const {chatIdAtom, publicKeyPemBase64Atom} = useMolecule(chatMolecule)
  const {offerPlacesAtom} = useMolecule(tradePlanMolecule)

  const openFlow = (
    params:
      | {
          screen: 'LocationMapSelect'
          params: {initialLocation: DraftPlace} | undefined
        }
      | {
          screen: 'LocationMapPreview'
          params: {selectedLocation: DraftPlace; isReadOnly: true}
        }
      | {
          screen: 'CalculateAmount'
          params: {amountData: AmountData | undefined}
        }
  ): void => {
    navigation.navigate('TradeChecklistFlow', {
      chatId: store.get(chatIdAtom),
      inboxKey: store.get(publicKeyPemBase64Atom),
      ...params,
    })
  }

  return {
    openMap: (around) => {
      const initialLocation = around ?? store.get(offerPlacesAtom)[0]
      openFlow({
        screen: 'LocationMapSelect',
        params: initialLocation ? {initialLocation} : undefined,
      })
    },
    showOnMap: (place) => {
      openFlow({
        screen: 'LocationMapPreview',
        params: {selectedLocation: place, isReadOnly: true},
      })
    },
    openCalculator: (amountData) => {
      openFlow({screen: 'CalculateAmount', params: {amountData}})
    },
  }
}
