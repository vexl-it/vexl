import Clipboard from '@react-native-clipboard/clipboard'
import {
  Button,
  Calendar,
  ChevronDown,
  Copy,
  IconButton,
  Typography,
} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, Effect} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {useTheme, XStack, YStack} from 'tamagui'
import {
  amountDetail,
  capitalize,
  valuesLabel,
} from '../../../../state/tradePlan/labels'
import {type TermKey} from '../../../../state/tradePlan/plan'
import {exactOption} from '../../../../state/tradePlan/times'
import {toastNotificationAtom} from '../../../ToastNotification/atom'
import {chatMolecule} from '../../atoms'
import {tradePlanMolecule} from './molecule'
import {ChipWrap, PlanChip} from './PlanChip'
import {PlanRow} from './PlanRow'
import {usePlanPickers} from './usePlanPickers'

function NetworkChoice(): React.ReactElement | null {
  const {chooseNetworkActionAtom, networkChoicesAtom, planAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const choices = useAtomValue(networkChoicesAtom)
  const {network} = useAtomValue(planAtom)
  const {t} = useAtomValue(voiceAtom)
  const chooseNetwork = useSetAtom(chooseNetworkActionAtom)
  const label = {
    LIGHTING: t('tradeChecklist.network.lightning'),
    ON_CHAIN: t('tradeChecklist.network.onChain'),
  }

  if (choices.length === 0)
    return network?.btcNetwork ? (
      <Typography variant="description" color="$foregroundSecondary" px="$5">
        {t('tradePlan.message.network', {network: label[network.btcNetwork]})}
      </Typography>
    ) : null

  return (
    <YStack gap="$3">
      <Typography variant="description" color="$foregroundSecondary" px="$5">
        {t('tradePlan.askNetwork')}
      </Typography>
      <ChipWrap>
        {Array.map(choices, (choice) => (
          <PlanChip
            key={choice}
            label={label[choice]}
            selected={network?.btcNetwork === choice}
            onPress={() => {
              if (network?.btcNetwork !== choice)
                Effect.runFork(chooseNetwork(choice))
            }}
          />
        ))}
      </ChipWrap>
    </YStack>
  )
}

/** Everything about the meeting in one place, and what to do with it. */
export function Overview({
  onOpenPad,
}: {
  readonly onOpenPad: (term: TermKey) => void
}): React.ReactElement {
  const {addEventToCalendarActionAtom, calendarEventIdAtom} =
    useMolecule(chatMolecule)
  const {isOverviewOpenAtom, planAtom, termsAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const {when, where, amount} = useAtomValue(planAtom)
  const terms = useAtomValue(termsAtom)
  const voice = useAtomValue(voiceAtom)
  const calendarEventId = useAtomValue(calendarEventIdAtom)
  const addEventToCalendar = useSetAtom(addEventToCalendarActionAtom)
  const setIsOpen = useSetAtom(isOverviewOpenAtom)
  const setToastNotification = useSetAtom(toastNotificationAtom)
  const {showOnMap} = usePlanPickers()
  const theme = useTheme()
  const {t} = voice

  const values = {
    when: when.agreed === undefined ? undefined : [exactOption(when.agreed)],
    where: where.agreed?.data,
    amount: amount.agreed,
  }
  const details = {
    when: undefined,
    where: values.where?.area ? undefined : values.where?.address,
    amount: values.amount && amountDetail(values.amount, voice),
  }

  return (
    <YStack gap="$4">
      <XStack ai="center" px="$5">
        <Typography
          f={1}
          variant="paragraphSmallBold"
          color="$foregroundPrimary"
        >
          {t('tradePlan.yourPlan')}
        </Typography>
        <IconButton
          backgroundColor="transparent"
          aria-label={t('tradePlan.hide')}
          onPress={() => {
            setIsOpen(false)
          }}
        >
          <ChevronDown size={20} color={theme.foregroundSecondary.get()} />
        </IconButton>
      </XStack>
      {Array.map(terms, (term) => (
        <PlanRow
          key={term}
          term={term}
          value={
            capitalize(valuesLabel({[term]: values[term]}, voice), voice) ||
            t('tradePlan.notYet')
          }
          detail={details[term]}
          onShowMap={
            term === 'where' && values.where && !values.where.area
              ? () => {
                  if (values.where) showOnMap(values.where)
                }
              : undefined
          }
          onChange={() => {
            onOpenPad(term)
          }}
        />
      ))}
      {amount.agreed ? <NetworkChoice /> : null}
      {values.when || (values.where && !values.where.area) ? (
        <XStack gap="$3" px="$5">
          {values.where && !values.where.area ? (
            <Button
              f={1}
              size="medium"
              numberOfLines={2}
              variant="secondary"
              icon={Copy}
              onPress={() => {
                if (!values.where) return
                Clipboard.setString(values.where.address)
                setToastNotification(t('common.copied'))
              }}
            >
              {t('vexlbot.copyAddressInfo')}
            </Button>
          ) : null}
          {values.when ? (
            <Button
              f={1}
              size="medium"
              numberOfLines={2}
              variant={calendarEventId ? 'secondary' : 'primary'}
              icon={Calendar}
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
        </XStack>
      ) : null}
    </YStack>
  )
}
