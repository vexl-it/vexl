import {Checkmark, Typography} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, Option} from 'effect'
import {useAtomValue} from 'jotai'
import React from 'react'
import {useTheme, XStack, YStack} from 'tamagui'
import {type ChatMessageWithState} from '../../../../state/chat/domain'
import {hasValues} from '../../../../state/tradePlan/draft'
import {capitalize, valuesLabel} from '../../../../state/tradePlan/labels'
import {type PlanValues} from '../../../../state/tradePlan/plan'
import {tradePlanMolecule} from './molecule'
import {TERM_ICONS} from './PlanRow'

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

/**
 * Updates one side sent together, told in the language of this phone, without
 * what their typed words already say.
 */
export function TradePlanMessage({
  messages,
  words = '',
}: {
  readonly messages: readonly ChatMessageWithState[]
  readonly words?: string | undefined
}): React.ReactElement {
  const {eventsAtom, readWordsAtom, voiceAtom} = useMolecule(tradePlanMolecule)
  const allEvents = useAtomValue(eventsAtom)
  const readWords = useAtomValue(readWordsAtom)
  const voice = useAtomValue(voiceAtom)
  const theme = useTheme()
  const {t} = voice

  const events = Array.filterMap(messages, ({message}) =>
    Option.fromNullable(allEvents.get(message.uuid))
  )
  const merged = (key: 'suggested' | 'agreed' | 'kept'): PlanValues =>
    Array.reduce(events, {}, (values: PlanValues, event) => ({
      ...values,
      ...event[key],
    }))
  const {when, where, amount} = merged('suggested')
  const said = readWords(words, messages[0]?.message.time ?? voice.now)
  const suggested: PlanValues = {
    when: said.time ? undefined : when,
    where: said.placeId ? undefined : where,
    amount: said.amount ? undefined : amount,
  }
  const agreed = merged('agreed')
  const kept = merged('kept')
  const network = Array.findFirst(events, (event) =>
    Option.fromNullable(event.network?.btcNetwork)
  ).pipe(Option.getOrUndefined)
  const SuggestedIcon =
    TERM_ICONS[suggested.when ? 'when' : suggested.where ? 'where' : 'amount']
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
        <XStack
          ai="center"
          gap="$2"
          alignSelf={isMine ? 'flex-end' : 'flex-start'}
          maxWidth="80%"
          mx="$5"
          mt="$3"
        >
          <SuggestedIcon size={16} color={theme.foregroundSecondary.get()} />
          <Typography
            variant="description"
            color="$foregroundSecondary"
            flexShrink={1}
          >
            {capitalize(valuesLabel(suggested, voice), voice)}
          </Typography>
        </XStack>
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
