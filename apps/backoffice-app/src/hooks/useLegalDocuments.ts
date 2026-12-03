import {makeApiErrorMessage} from '@/src/services/apiErrorMessage'
import {makeLegalDocumentsAdminClient} from '@/src/services/contentAdminApi'
import {
  type LegalDocumentsVersion,
  type LegalDocumentsVersionInput,
} from '@vexl-next/domain/src/general/legalDocuments'
import {useCallback, useEffect, useState} from 'react'
import {useAdminApi} from './useAdminApi'

export const legalDocumentsErrorMessage = makeApiErrorMessage({})

/** All published versions, newest first; null until loaded. */
export function useLegalDocuments() {
  const api = useAdminApi(
    makeLegalDocumentsAdminClient,
    legalDocumentsErrorMessage
  )
  const [versions, setVersions] = useState<
    readonly LegalDocumentsVersion[] | null
  >(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const response = await api((client) =>
        client.listLegalDocumentsVersions()
      )
      setVersions(response.versions)
    } catch (error) {
      setLoadError(legalDocumentsErrorMessage(error))
    }
  }, [api])

  useEffect(() => {
    void load()
  }, [load])

  const publish = async (
    payload: LegalDocumentsVersionInput
  ): Promise<LegalDocumentsVersion> => {
    const version = await api((client) =>
      client.publishLegalDocumentsVersion({payload})
    )
    setVersions((current) => [version, ...(current ?? [])])
    return version
  }

  return {versions, loadError, load, publish}
}
