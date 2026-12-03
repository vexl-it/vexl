import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {ClubUuid} from '@vexl-next/domain/src/general/clubs'
import {JSDateString} from '@vexl-next/domain/src/utility/JSDateString.brand'
import {Schema} from 'effect'
import {changedOfferFields, copyOfferFieldGroup} from './offerFormFieldGroups'
import {
  createInitialOfferFormState,
  mergeOfferFormStateIntoPublicPart,
  offerFormStateToNewOfferPublicPart,
  type OfferFormState,
} from './offerFormState'

jest.mock('../../../utils/getDefaultCurrency', () => ({
  __esModule: true,
  default: (): string => 'CZK',
}))
jest.mock('../../../utils/localization/getDefaultSpokenLanguage', () => ({
  __esModule: true,
  default: (): readonly string[] => ['ENG'],
}))
jest.mock('../../../utils/preferences', () => {
  const {atom} = jest.requireActual('jotai')
  return {currentAppLanguageAtom: atom('en')}
})

const originalExpirationDate = Schema.decodeSync(JSDateString)('2026-09-01')
const updatedExpirationDate = Schema.decodeSync(JSDateString)('2026-10-01')
const offerPublicKey = Schema.decodeSync(PublicKeyPemBase64)('publicKey')

const committedForm: OfferFormState = {
  ...createInitialOfferFormState(),
  feeAmount: 0,
  expirationDate: originalExpirationDate,
  intendedConnectionLevel: 'FIRST',
}

const workingForm: OfferFormState = {
  ...committedForm,
  feeAmount: 5,
  expirationDate: updatedExpirationDate,
  intendedConnectionLevel: 'ALL',
}

describe('copyOfferFieldGroup', () => {
  it('keeps expiration unchanged when saving the amount field', () => {
    const result = copyOfferFieldGroup('amount', workingForm, committedForm)

    expect(result.feeAmount).toBe(5)
    expect(result.expirationDate).toBe(originalExpirationDate)
  })

  it('saves expiration with the friend level field', () => {
    const result = copyOfferFieldGroup(
      'friendLevel',
      workingForm,
      committedForm
    )

    expect(result.feeAmount).toBe(0)
    expect(result.expirationDate).toBe(updatedExpirationDate)
    expect(result.intendedConnectionLevel).toBe('ALL')
  })

  it('removes expiration from an updated offer after it is cleared', () => {
    const clearedWorkingForm: OfferFormState = {
      ...workingForm,
      expirationDate: undefined,
    }
    const savedForm = copyOfferFieldGroup(
      'friendLevel',
      clearedWorkingForm,
      committedForm
    )
    const originalPublicPart = offerFormStateToNewOfferPublicPart({
      state: committedForm,
      offerPublicKey,
    })

    const result = mergeOfferFormStateIntoPublicPart(
      savedForm,
      originalPublicPart
    )

    expect(result).not.toHaveProperty('expirationDate')
  })

  it('omits a cleared expiration from a new offer', () => {
    const clearedWorkingForm: OfferFormState = {
      ...workingForm,
      expirationDate: undefined,
    }

    const result = offerFormStateToNewOfferPublicPart({
      state: clearedWorkingForm,
      offerPublicKey,
    })

    expect(result).not.toHaveProperty('expirationDate')
  })
})

describe('changedOfferFields', () => {
  it('counts changed rows once and drops rows restored to their original values', () => {
    const edited = {...workingForm, amountBottomLimit: 100, satsValue: 200}
    expect(changedOfferFields(edited, committedForm)).toEqual([
      'amount',
      'friendLevel',
    ])
    const restored = copyOfferFieldGroup('amount', committedForm, edited)
    expect(changedOfferFields(restored, committedForm)).toEqual(['friendLevel'])
    expect(
      changedOfferFields(
        copyOfferFieldGroup('friendLevel', committedForm, restored),
        committedForm
      )
    ).toEqual([])
  })
  it('compares club membership independently of selection order', () => {
    const first = Schema.decodeSync(ClubUuid)(
      '11111111-1111-4111-8111-111111111111'
    )
    const second = Schema.decodeSync(ClubUuid)(
      '22222222-2222-4222-8222-222222222222'
    )
    const original = {...committedForm, selectedClubsUuids: [first, second]}
    expect(
      changedOfferFields(
        {...original, selectedClubsUuids: [second, first]},
        original
      )
    ).toEqual([])
    expect(
      changedOfferFields({...original, selectedClubsUuids: []}, original)
    ).toEqual(['clubs'])
  })
})
