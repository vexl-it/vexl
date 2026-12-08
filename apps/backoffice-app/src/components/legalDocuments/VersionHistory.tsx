import {Badge, Card, Table, Td, Th, Tr} from '@/src/components/ui'
import {formatDateTime} from '@/src/services/format'
import {sortedLocales} from '@/src/services/legalDocuments'
import {
  type LegalDocumentsBanner,
  type LegalDocumentsVersion,
} from '@vexl-next/domain/src/general/legalDocuments'
import {Array, Option} from 'effect'

function BannerBadge({
  banner,
}: {
  readonly banner: Option.Option<LegalDocumentsBanner>
}) {
  return Option.isSome(banner) ? (
    <Badge tone="info">Banner shown</Badge>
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
          <BannerBadge banner={version.banner} />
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
            <Th>Locales</Th>
            <Th>App banner</Th>
          </>
        }
      >
        {Array.map(versions, (version) => {
          const locales = sortedLocales(version.documents)
          return (
            <Tr key={version.id}>
              <Td className="whitespace-nowrap tabular-nums">
                {formatDateTime(version.publishedAt)}
              </Td>
              <Td
                className="whitespace-nowrap text-ink-muted"
                title={Array.join(locales, ', ')}
              >
                {locales.length} locales
              </Td>
              <Td className="min-w-64 max-w-xl">
                {Option.match(version.banner, {
                  onNone: () => <Badge>Silent update</Badge>,
                  onSome: ({title, description}) => (
                    <>
                      <p className="font-semibold text-ink">{title.en}</p>
                      <p className="line-clamp-3 whitespace-pre-line text-ink-muted">
                        {description.en}
                      </p>
                    </>
                  ),
                })}
              </Td>
            </Tr>
          )
        })}
      </Table>
    </Card>
  )
}
