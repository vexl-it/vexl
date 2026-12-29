import {Button} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, Effect} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useState} from 'react'
import {YStack} from 'tamagui'
import {hasValues} from '../../../../state/tradePlan/draft'
import {
  capitalize,
  detailLabel,
  valuesLabel,
} from '../../../../state/tradePlan/labels'
import {type PlanValues, type TermKey} from '../../../../state/tradePlan/plan'
import {exactOption} from '../../../../state/tradePlan/times'
import {chatMolecule} from '../../atoms'
import {tradePlanMolecule} from './molecule'
import {ChipWrap, PlanChip} from './PlanChip'
import {PlanRow} from './PlanRow'

function NetworkRow(): React.ReactElement | null {
  const {chooseNetworkActionAtom, networkChoicesAtom, planAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const choices = useAtomValue(networkChoicesAtom)
  const btcNetwork = useAtomValue(planAtom).network?.btcNetwork
  const {t} = useAtomValue(voiceAtom)
  const chooseNetwork = useSetAtom(chooseNetworkActionAtom)
  const [isOpen, setIsOpen] = useState(false)
  const name = t('tradeChecklist.network.network')
  const label = {
    LIGHTING: t('tradeChecklist.network.lightning'),
    ON_CHAIN: t('tradeChecklist.network.onChain'),
  }

  if (choices.length === 0 && !btcNetwork) return null

  return (
    <YStack>
      <PlanRow
        value={btcNetwork ? label[btcNetwork] : name}
        detail={
          btcNetwork
            ? name
            : Array.map(choices, (choice) => label[choice]).join(' / ')
        }
        isSet={!!btcNetwork}
        isExpanded={isOpen}
        onPress={
          choices.length > 0
            ? () => {
                setIsOpen(!isOpen)
              }
            : undefined
        }
      />
      {isOpen ? (
        <ChipWrap>
          {Array.map(choices, (choice) => (
            <PlanChip
              key={choice}
              label={label[choice]}
              selected={btcNetwork === choice}
              onPress={() => {
                setIsOpen(false)
                if (btcNetwork !== choice) Effect.runFork(chooseNetwork(choice))
              }}
            />
          ))}
        </ChipWrap>
      ) : null}
    </YStack>
  )
}

/** What counts now and what is still open. The header line closes it. */
export function Overview({
  onOpenPad,
}: {
  readonly onOpenPad: (term: TermKey) => void
}): React.ReactElement {
  const {addEventToCalendarActionAtom, calendarEventIdAtom} =
    useMolecule(chatMolecule)
  const {planAtom, termsAtom, voiceAtom} = useMolecule(tradePlanMolecule)
  const {when, where, amount} = useAtomValue(planAtom)
  const terms = useAtomValue(termsAtom)
  const voice = useAtomValue(voiceAtom)
  const calendarEventId = useAtomValue(calendarEventIdAtom)
  const addEventToCalendar = useSetAtom(addEventToCalendarActionAtom)
  const {t} = voice

  const agreed: PlanValues = {
    when: when.agreed === undefined ? undefined : [exactOption(when.agreed)],
    where: where.agreed?.data,
    amount: amount.agreed,
  }
  const suggested: PlanValues = {
    when: when.open?.value,
    where: where.open?.value.data,
    amount: amount.open?.value,
  }
  const names = {
    when: t('tradePlan.time'),
    where: t('tradePlan.place'),
    amount: t('tradePlan.amount'),
  }

  return (
    <YStack>
      {Array.map(terms, (term) => {
        const counts = {[term]: agreed[term]}
        const waits = {[term]: suggested[term]}
        const shown = hasValues(counts) ? counts : waits
        return (
          <PlanRow
            key={term}
            value={capitalize(valuesLabel(shown, voice), voice) || names[term]}
            detail={
              hasValues(shown)
                ? detailLabel(shown, voice)
                : t('tradePlan.notYet')
            }
            isSet={hasValues(counts)}
            note={
              hasValues(counts) && hasValues(waits)
                ? t('tradePlan.youSuggested', {
                    value: valuesLabel(waits, voice),
                  })
                : undefined
            }
            onPress={() => {
              onOpenPad(term)
            }}
          />
        )
      })}
      {amount.agreed ? <NetworkRow /> : null}
      {agreed.when ? (
        <Button
          mx="$5"
          mt="$3"
          size="medium"
          variant="secondary"
          onPress={() => {
            void addEventToCalendar()()
          }}
        >
          {t(
            calendarEventId
              ? 'tradePlan.updateCalendar'
              : 'vexlbot.addEventToCalendar'
          )}
        </Button>
      ) : null}
    </YStack>
  )
}
