import {Badge, Card, Table, Td, Th, Tr} from '@/src/components/ui'
import {formatDateTime} from '@/src/services/format'
import {DOCUMENT_NAMES, sortedLocales} from '@/src/services/legalDocuments'
import {
  type LegalDocumentsVersion,
  type LegalDocumentType,
} from '@vexl-next/domain/src/general/legalDocuments'
import {Array, Option, pipe, Record} from 'effect'

function NotifiedDocuments({
  notifyAbout,
}: {
  readonly notifyAbout: readonly LegalDocumentType[]
}) {
  return Array.isNonEmptyReadonlyArray(notifyAbout) ? (
    <div className="flex flex-wrap gap-1">
      {Array.map(notifyAbout, (type) => (
        <Badge key={type} tone="info">
          {DOCUMENT_NAMES[type]}
        </Badge>
      ))}
    </div>
  ) : (
    <Badge>Silent update</Badge>
  )
}

export function CurrentVersionCard({
  version,
}: {
  readonly version: LegalDocumentsVersion
}) {
  const locales = sortedLocales(version.documents)
  return (
    <Card title="Current version">
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">
            {formatDateTime(version.publishedAt)}
          </span>
          <NotifiedDocuments notifyAbout={version.notifyAbout} />
        </div>
        <p className="text-ink-muted">{locales.length} locales</p>
        <div className="flex flex-wrap gap-1">
          {Array.map(locales, (locale) => (
            <Badge key={locale}>{locale}</Badge>
          ))}
        </div>
      </div>
    </Card>
  )
}

const summaryOf = (version: LegalDocumentsVersion): string =>
  pipe(
    Record.get(version.changesSummary, 'en'),
    Option.orElse(() => Array.head(Record.values(version.changesSummary))),
    Option.getOrElse(() => '—')
  )

export function VersionHistory({
  versions,
}: {
  readonly versions: readonly LegalDocumentsVersion[]
}) {
  return (
    <Card flush title="Version history" description="Newest first.">
      <Table
        head={
          <>
            <Th>Published</Th>
            <Th>Users notified about</Th>
            <Th>Locales</Th>
            <Th>What changed</Th>
          </>
        }
      >
        {Array.map(versions, (version) => {
          const locales = sortedLocales(version.documents)
          const summaryLocales = sortedLocales(version.changesSummary)
          return (
            <Tr key={version.id}>
              <Td className="whitespace-nowrap tabular-nums">
                {formatDateTime(version.publishedAt)}
              </Td>
              <Td>
                <NotifiedDocuments notifyAbout={version.notifyAbout} />
              </Td>
              <Td
                className="whitespace-nowrap text-ink-muted"
                title={Array.join(locales, ', ')}
              >
                {locales.length} locales
              </Td>
              <Td className="min-w-64 max-w-xl">
                <p className="line-clamp-3 whitespace-pre-line">
                  {summaryOf(version)}
                </p>
                {Array.isNonEmptyReadonlyArray(summaryLocales) ? (
                  <p className="mt-0.5 text-xs text-ink-subtle">
                    In {Array.join(summaryLocales, ', ')}
                  </p>
                ) : null}
              </Td>
            </Tr>
          )
        })}
      </Table>
    </Card>
  )
}
