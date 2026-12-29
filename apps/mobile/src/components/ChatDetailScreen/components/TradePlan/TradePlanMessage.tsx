import {Checkmark, Typography} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, Option} from 'effect'
import {useAtomValue} from 'jotai'
import React from 'react'
import {useTheme, XStack, YStack} from 'tamagui'
import {type ChatMessageWithState} from '../../../../state/chat/domain'
import {hasValues} from '../../../../state/tradePlan/draft'
import {
  capitalize,
  valueLabels,
  valuesLabel,
} from '../../../../state/tradePlan/labels'
import {type PlanValues} from '../../../../state/tradePlan/plan'
import {tradePlanMolecule} from './molecule'

function Note({children}: {readonly children: string}): React.ReactElement {
  const theme = useTheme()
  return (
    <XStack ai="center" jc="center" gap="$2" px="$7" mt="$3">
      <Checkmark size={16} color={theme.foregroundSecondary.get()} />
      <Typography
        variant="description"
        color="$foregroundSecondary"
        flexShrink={1}
      >
        {children}
      </Typography>
    </XStack>
  )
}

/** Updates one side sent together, told in the language of this phone. */
export function TradePlanMessage({
  messages,
}: {
  readonly messages: readonly ChatMessageWithState[]
}): React.ReactElement {
  const {eventsAtom, voiceAtom} = useMolecule(tradePlanMolecule)
  const allEvents = useAtomValue(eventsAtom)
  const voice = useAtomValue(voiceAtom)
  const {t} = voice

  const events = Array.filterMap(messages, ({message}) =>
    Array.head(Array.filter([allEvents.get(message.uuid)], (event) => !!event))
  )
  const merged = (key: 'suggested' | 'agreed' | 'kept'): PlanValues =>
    Array.reduce(events, {}, (values: PlanValues, event) => ({
      ...values,
      ...event[key],
    }))
  const suggested = merged('suggested')
  const agreed = merged('agreed')
  const kept = merged('kept')
  const network = Array.last(
    Array.filterMap(events, (event) =>
      Option.fromNullable(event.network?.btcNetwork)
    )
  ).pipe(Option.getOrUndefined)
  const isMine = messages[0]?.state !== 'received'

  return (
    <YStack>
      {hasValues(agreed) ? (
        <Note>
          {t('tradePlan.message.agreed', {items: valuesLabel(agreed, voice)})}
        </Note>
      ) : null}
      {hasValues(kept) ? (
        <Note>
          {t('tradePlan.message.kept', {items: valuesLabel(kept, voice)})}
        </Note>
      ) : null}
      {hasValues(suggested) ? (
        <YStack
          alignSelf={isMine ? 'flex-end' : 'flex-start'}
          maxWidth="80%"
          mx="$5"
          mt="$2"
          px="$4"
          py="$4"
          gap="$1"
          borderRadius="$6"
          backgroundColor={
            isMine ? '$accentYellowPrimary' : '$backgroundTertiary'
          }
        >
          {Array.map(valueLabels(suggested, voice), (label) => (
            <Typography
              key={label}
              variant="paragraph"
              color={isMine ? '$black100' : '$foregroundPrimary'}
            >
              {capitalize(label, voice)}
            </Typography>
          ))}
        </YStack>
      ) : null}
      {network ? (
        <Note>
          {t('tradePlan.message.network', {
            network: t(
              network === 'LIGHTING'
                ? 'tradeChecklist.network.lightning'
                : 'tradeChecklist.network.onChain'
            ),
          })}
        </Note>
      ) : null}
    </YStack>
  )
}
