import {
  Checkmark,
  ChevronDown,
  ChevronRight,
  InfoCircle,
  Reply,
  SandWatch,
  Typography,
} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, pipe} from 'effect'
import {useAtom, useAtomValue} from 'jotai'
import React from 'react'
import {Keyboard} from 'react-native'
import {useTheme, XStack, YStack} from 'tamagui'
import {capitalize, shortValuesLabel} from '../../../../state/tradePlan/labels'
import {exactOption, upcomingOptions} from '../../../../state/tradePlan/times'
import {tradePlanMolecule} from './molecule'

const STATUS_ICONS = {
  agreed: Checkmark,
  yours: Reply,
  waiting: SandWatch,
  passed: InfoCircle,
} as const

export function useIsPlanStarted(): boolean {
  const {isActiveAtom, planAtom} = useMolecule(tradePlanMolecule)
  const isActive = useAtomValue(isActiveAtom)
  const {when, where, amount} = useAtomValue(planAtom)
  return (
    isActive &&
    [when, where, amount].some((term) => !!term.open || !!term.agreed)
  )
}

/** Always under the header: what counts now and whose turn it is. */
export function TradePlanLine(): React.ReactElement {
  const {
    isAnswerHiddenAtom,
    isInputFocusedAtom,
    isOverviewOpenAtom,
    planAtom,
    termsAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const plan = useAtomValue(planAtom)
  const terms = useAtomValue(termsAtom)
  const voice = useAtomValue(voiceAtom)
  const [isAnswerHidden, setIsAnswerHidden] = useAtom(isAnswerHiddenAtom)
  const [isOverviewOpen, setIsOverviewOpen] = useAtom(isOverviewOpenAtom)
  const isInputFocused = useAtomValue(isInputFocusedAtom)
  const theme = useTheme()
  const {t} = voice

  const hasPassed =
    !!plan.when.open &&
    upcomingOptions(plan.when.open.value, voice.now).length === 0
  const openTerms = Array.filter(
    terms,
    (term) => !!plan[term].open && !(term === 'when' && hasPassed)
  )
  const isMyTurn = openTerms.some((term) => plan[term].open?.by === 'them')
  const isChange = openTerms.some(
    (term) =>
      plan[term].agreed !== undefined &&
      plan[term].open?.by === (isMyTurn ? 'them' : 'me')
  )
  const areAllAgreed = terms.every((term) => plan[term].agreed !== undefined)

  const [mark, status] =
    openTerms.length > 0
      ? isMyTurn
        ? ([
            'yours',
            t(
              isChange
                ? 'tradePlan.status.theyChange'
                : 'tradePlan.status.yourTurn'
            ),
          ] as const)
        : ([
            'waiting',
            t(
              isChange ? 'tradePlan.status.iChange' : 'tradePlan.status.waiting'
            ),
          ] as const)
      : hasPassed && plan.when.agreed === undefined
        ? (['passed', t('tradePlan.status.passed')] as const)
        : ([
            'agreed',
            t(
              areAllAgreed
                ? 'tradePlan.status.agreed'
                : 'tradePlan.status.agreedSoFar'
            ),
          ] as const)
  const Icon = STATUS_ICONS[mark]
  const isOpen =
    !isInputFocused && (isMyTurn ? !isAnswerHidden : isOverviewOpen)
  const Chevron = isOpen ? ChevronDown : ChevronRight

  const values = Array.map(terms, (term) => {
    const {agreed, open} = plan[term]
    const isAgreed = agreed !== undefined
    return {
      term,
      isAgreed,
      label: shortValuesLabel(
        {
          when:
            term !== 'when'
              ? undefined
              : plan.when.agreed !== undefined
                ? [exactOption(plan.when.agreed)]
                : hasPassed
                  ? undefined
                  : open && plan.when.open?.value,
          where:
            term === 'where'
              ? (plan.where.agreed ?? plan.where.open?.value)?.data
              : undefined,
          amount:
            term === 'amount'
              ? (plan.amount.agreed ?? plan.amount.open?.value)
              : undefined,
        },
        voice
      ),
    }
  }).filter(({label}) => !!label)
  const isMixed =
    values.some(({isAgreed}) => isAgreed) &&
    values.some(({isAgreed}) => !isAgreed)

  return (
    <XStack
      ai="center"
      gap="$3"
      px="$5"
      py="$4"
      backgroundColor="$backgroundSecondary"
      role="button"
      aria-expanded={isOpen}
      pressStyle={{opacity: 0.7}}
      onPress={() => {
        Keyboard.dismiss()
        if (isMyTurn) setIsAnswerHidden(isOpen)
        else setIsOverviewOpen(!isOpen)
      }}
    >
      <YStack f={1} gap="$2">
        <XStack ai="center" gap="$2">
          <Icon size={16} color={theme.foregroundPrimary.get()} />
          <Typography
            f={1}
            variant="paragraphSmallBold"
            color="$foregroundPrimary"
          >
            {status}
          </Typography>
        </XStack>
        {values.length > 0 ? (
          <Typography variant="description" color="$foregroundSecondary">
            {pipe(
              values,
              Array.map(({isAgreed, label}, index) => {
                const text = index === 0 ? capitalize(label, voice) : label
                return isMixed && isAgreed ? `✓ ${text}` : text
              }),
              Array.join(' · ')
            )}
          </Typography>
        ) : null}
      </YStack>
      <Chevron size={20} color={theme.foregroundSecondary.get()} />
    </XStack>
  )
}
