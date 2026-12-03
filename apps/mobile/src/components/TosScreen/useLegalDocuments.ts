import {type LegalDocuments} from '@vexl-next/domain/src/general/legalDocuments'
import {Effect, Fiber} from 'effect'
import {useAtomValue} from 'jotai'
import {useCallback, useEffect, useState} from 'react'
import {apiAtom} from '../../api'
import {useTranslation} from '../../utils/localization/I18nProvider'

type LegalDocumentsState =
  | {readonly type: 'loading'}
  | {readonly type: 'failed'}
  | {readonly type: 'loaded'; readonly documents: LegalDocuments}

export default function useLegalDocuments(): {
  readonly state: LegalDocumentsState
  readonly retry: () => void
} {
  const api = useAtomValue(apiAtom)
  const {t} = useTranslation()
  const locale = t('localeName')
  const [state, setState] = useState<LegalDocumentsState>({type: 'loading'})
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const fiber = api.content.getLegalDocuments({locale}).pipe(
      Effect.match({
        onSuccess: ({documents}): LegalDocumentsState => ({
          type: 'loaded',
          documents,
        }),
        onFailure: (): LegalDocumentsState => ({type: 'failed'}),
      }),
      Effect.map(setState),
      Effect.runFork
    )

    return () => {
      Effect.runFork(Fiber.interrupt(fiber))
    }
  }, [api, locale, attempt])

  const retry = useCallback(() => {
    setState({type: 'loading'})
    setAttempt((one) => one + 1)
  }, [])

  return {state, retry}
}
