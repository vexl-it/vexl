import {type E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {Button, SelectableItem, YStack} from '@vexl-next/ui'
import {Array, Option, pipe} from 'effect'
import {useAtomValue} from 'jotai'
import React, {useState} from 'react'
import {pickedPhoneNumberInAccount} from '../state/session/sessionPhoneNumbers'
import {userPhoneNumbersAtom} from '../state/session/userDataAtoms'
import {getInternationalPhoneNumber} from '../utils/getInternationalPhoneNumber'
import {useTranslation} from '../utils/localization/I18nProvider'
import {EditIconButton} from './EditIconButton'

// Main number until the user picks another one. Undefined once the picked
// number leaves the account, until the user picks again.
export function usePickedPhoneNumber(): {
  readonly phoneNumbers: Array.NonEmptyReadonlyArray<E164PhoneNumber>
  readonly phoneNumber: E164PhoneNumber | undefined
  readonly pickPhoneNumber: (phoneNumber: E164PhoneNumber) => void
} {
  const phoneNumbers = useAtomValue(userPhoneNumbersAtom)
  const [picked, pickPhoneNumber] = useState<E164PhoneNumber>()

  return {
    phoneNumbers,
    phoneNumber: Option.getOrUndefined(
      pickedPhoneNumberInAccount(phoneNumbers, picked)
    ),
    pickPhoneNumber,
  }
}

// `children` places the "Change number" button, which is null for an account
// with a single number. The list of numbers opens below whatever it renders,
// and stays open while no number is picked.
export function ChangePhoneNumber({
  phoneNumbers,
  value,
  onValueChange,
  iconOnly = false,
  children,
}: {
  readonly phoneNumbers: readonly E164PhoneNumber[]
  readonly value: E164PhoneNumber | undefined
  readonly onValueChange: (phoneNumber: E164PhoneNumber) => void
  readonly iconOnly?: boolean
  readonly children: (
    changeButton: React.ReactElement | null
  ) => React.ReactNode
}): React.ReactElement {
  const {t} = useTranslation()
  const [choosing, setChoosing] = useState(false)
  const listShown = choosing || value === undefined
  const toggleChoosing = (): void => {
    setChoosing((prev) => !prev)
  }

  const changeButton = iconOnly ? (
    <EditIconButton
      aria-label={t('common.changePhoneNumber')}
      aria-expanded={listShown}
      onPress={toggleChoosing}
    />
  ) : (
    <Button
      variant="secondary"
      size="small"
      aria-expanded={listShown}
      onPress={toggleChoosing}
    >
      {t('common.changePhoneNumber')}
    </Button>
  )

  return (
    <>
      {children(
        phoneNumbers.length > 1 && value !== undefined ? changeButton : null
      )}
      {listShown ? (
        <YStack>
          {pipe(
            phoneNumbers,
            Array.map((one) => (
              <SelectableItem
                key={one}
                label={getInternationalPhoneNumber(one)}
                selected={one === value}
                onPress={() => {
                  onValueChange(one)
                  setChoosing(false)
                }}
              />
            ))
          )}
        </YStack>
      ) : null}
    </>
  )
}
