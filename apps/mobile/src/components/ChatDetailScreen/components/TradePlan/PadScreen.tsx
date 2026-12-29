import Clipboard from '@react-native-clipboard/clipboard'
import {ChevronLeft, IconButton, Typography} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useState} from 'react'
import {useTheme, XStack, YStack} from 'tamagui'
import {isTaken} from '../../../../state/tradePlan/draft'
import {placeName} from '../../../../state/tradePlan/labels'
import {type TermKey} from '../../../../state/tradePlan/plan'
import {toastNotificationAtom} from '../../../ToastNotification/atom'
import {tradePlanMolecule} from './molecule'
import {Pad} from './Pads'
import {QuietButton} from './QuietButton'
import {usePlanPickers} from './usePlanPickers'

function Action({
  children,
  onPress,
}: {
  readonly children: string
  readonly onPress: () => void
}): React.ReactElement {
  return (
    <XStack
      ai="center"
      px="$5"
      minHeight="$9.5"
      role="button"
      pressStyle={{opacity: 0.7}}
      onPress={onPress}
    >
      <Typography variant="paragraphSmall" color="$foregroundPrimary">
        {children}
      </Typography>
    </XStack>
  )
}

/** What is behind a line of the plan. */
export function PadScreen({
  onClose,
  term,
}: {
  readonly onClose: () => void
  readonly term: TermKey
}): React.ReactElement {
  const {
    draftAtom,
    leaveOutActionAtom,
    offeredAtom,
    patchDraftActionAtom,
    planAtom,
    replyAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const draft = useAtomValue(draftAtom)
  const offered = useAtomValue(offeredAtom)
  const plan = useAtomValue(planAtom)
  const {suggesting} = useAtomValue(replyAtom)
  const {t} = useAtomValue(voiceAtom)
  const leaveOut = useSetAtom(leaveOutActionAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)
  const setToastNotification = useSetAtom(toastNotificationAtom)
  const {showOnMap} = usePlanPickers()
  const theme = useTheme()
  const [isChoosing, setIsChoosing] = useState(false)

  const place = offered.where ?? plan.where.agreed?.data
  const knownPlace =
    term === 'where' && !draft.where && !isChoosing && !place?.area
      ? place
      : undefined
  const isFirst = plan[term].agreed === undefined && !plan[term].open
  const names = {
    when: t(isFirst ? 'tradePlan.time' : 'tradePlan.otherTime'),
    where: t(isFirst ? 'tradePlan.place' : 'tradePlan.otherPlace'),
    amount: t(isFirst ? 'tradePlan.amount' : 'tradePlan.otherAmount'),
  }

  return (
    <YStack>
      <XStack ai="center" gap="$1" pl="$2">
        <IconButton
          backgroundColor="transparent"
          aria-label={t('common.back')}
          onPress={onClose}
        >
          <ChevronLeft size={20} color={theme.foregroundPrimary.get()} />
        </IconButton>
        <Typography
          f={1}
          variant="paragraphSmallBold"
          color="$foregroundPrimary"
        >
          {knownPlace ? placeName(knownPlace) : names[term]}
        </Typography>
        {suggesting[term] ? (
          <QuietButton
            onPress={() => {
              patchDraft(
                term,
                term === 'when'
                  ? {days: undefined, time: undefined}
                  : {[term]: undefined}
              )
              onClose()
            }}
          >
            {t('tradePlan.remove')}
          </QuietButton>
        ) : offered[term] && isTaken(draft, term) ? (
          <QuietButton
            onPress={() => {
              leaveOut(term)
              onClose()
            }}
          >
            {t('tradePlan.leaveOpen')}
          </QuietButton>
        ) : null}
      </XStack>
      {knownPlace ? (
        <>
          <Typography
            variant="description"
            color="$foregroundSecondary"
            px="$5"
            pb="$2"
          >
            {knownPlace.address}
          </Typography>
          <Action
            onPress={() => {
              showOnMap(knownPlace)
            }}
          >
            {t('marketplace.showOnMap')}
          </Action>
          <Action
            onPress={() => {
              Clipboard.setString(knownPlace.address)
              setToastNotification(t('common.copied'))
            }}
          >
            {t('vexlbot.copyAddressInfo')}
          </Action>
          <Action
            onPress={() => {
              setIsChoosing(true)
            }}
          >
            {names.where}
          </Action>
        </>
      ) : (
        <Pad term={term} />
      )}
    </YStack>
  )
}
