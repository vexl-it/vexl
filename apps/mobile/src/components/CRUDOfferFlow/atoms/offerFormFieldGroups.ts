import {Array, Struct} from 'effect'
import {deepEqual} from 'fast-equals'
import {type EditableOfferField} from '../offerSetupSteps'
import {type OfferFormState} from './offerFormState'

export const offerFieldGroups = {
  amount: [
    'currency',
    'amountBottomLimit',
    'amountTopLimit',
    'feeAmount',
    'feeState',
  ],
  location: ['locationState', 'location', 'paymentMethod'],
  network: ['btcNetwork'],
  describe: ['offerDescription'],
  language: ['spokenLanguages'],
  productCategory: ['productCategories'],
  friendLevel: ['intendedConnectionLevel', 'expirationDate'],
  clubs: ['selectedClubsUuids'],
} satisfies Record<EditableOfferField, ReadonlyArray<keyof OfferFormState>>

export function copyOfferFieldGroup(
  field: EditableOfferField,
  source: OfferFormState,
  target: OfferFormState
): OfferFormState {
  return {...target, ...Struct.pick(source, ...offerFieldGroups[field])}
}

export function offerFieldGroupChanged(
  field: EditableOfferField,
  current: OfferFormState,
  original: OfferFormState
): boolean {
  if (field === 'clubs')
    return !deepEqual(
      new Set(current.selectedClubsUuids),
      new Set(original.selectedClubsUuids)
    )

  return Array.some(
    offerFieldGroups[field],
    (key) => !deepEqual(current[key], original[key])
  )
}

export function changedOfferFields(
  current: OfferFormState,
  original: OfferFormState
): EditableOfferField[] {
  return Array.filter(Struct.keys(offerFieldGroups), (field) =>
    offerFieldGroupChanged(field, current, original)
  )
}
