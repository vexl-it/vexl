import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder'
import {
  ClubAdmitionRequest,
  ClubCode,
} from '@vexl-next/domain/src/general/clubs'
import {
  LegalDocumentType,
  LINK_TYPE_LEGAL_DOCUMENT,
} from '@vexl-next/domain/src/general/legalDocuments'
import {parseUrlWithSearchParams} from '@vexl-next/domain/src/utility/parseUrlWithSearchParams'
import {
  compare,
  VersionString,
} from '@vexl-next/domain/src/utility/VersionString.brand'
import {Effect, flow, Option, Schema} from 'effect'
import {ImportContactFromLinkPayloadE} from '../../state/contacts/domain'
import {version} from '../environment'
import {PreviewChannel} from '../prPreview/domain'
import {
  LINK_TYPE_GOLDEN_GLASSES,
  LINK_TYPE_IMPORT_CONTACT,
  LINK_TYPE_IMPORT_CONTACT_V2,
  LINK_TYPE_JOIN_CLUB,
  LINK_TYPE_LOAD_PR_PREVIEW,
  LINK_TYPE_OPEN_CHAT,
  LINK_TYPE_REQUEST_CLUB_ADMITION,
  VEXL_LINK_ORIGIN,
  VEXL_LINK_PATHNAME,
} from './domain'

export class InvalidDeepLinkError extends Schema.TaggedError<InvalidDeepLinkError>(
  'InvalidDeepLinkError'
)('InvalidDeepLinkError', {
  cause: Schema.Unknown,
  originalLink: Schema.Unknown,
}) {}

export class DeepLinkMeantForNewerVersionError extends Schema.TaggedError<DeepLinkMeantForNewerVersionError>(
  'DeepLinkMeantForNewerVersionError'
)('DeepLinkMeantForNewerVersionError', {
  minimalVersionRequired: Schema.optional(VersionString),
}) {}

const DeeplinkPayloadVersion = Schema.Struct({
  version: Schema.optionalWith(VersionString, {as: 'Option'}),
})

const DeepLinkGoldenGlassesWithType = Schema.Struct({
  ...DeeplinkPayloadVersion.fields,
  type: Schema.Literal(LINK_TYPE_GOLDEN_GLASSES),
})

const DeepLinkGoldenGlassesWithLinkBackwardCompatible = Schema.transform(
  Schema.Struct({
    ...DeeplinkPayloadVersion.fields,
    link: Schema.Literal(LINK_TYPE_GOLDEN_GLASSES),
  }),
  DeepLinkGoldenGlassesWithType,
  {
    encode: (i, a) => ({...a, link: a.type}),
    decode: (i, a) => ({...a, type: a.link}),
    strict: true,
  }
)

export const DeepLinkGoldenGlasses = Schema.Union(
  DeepLinkGoldenGlassesWithType,
  DeepLinkGoldenGlassesWithLinkBackwardCompatible
)

export const DeepLinkClubJoin = Schema.Struct({
  ...DeeplinkPayloadVersion.fields,
  type: Schema.Literal(LINK_TYPE_JOIN_CLUB),
  code: ClubCode,
})

export const DeepLinkImportContact = Schema.Struct({
  ...DeeplinkPayloadVersion.fields,
  type: Schema.Literal(LINK_TYPE_IMPORT_CONTACT),
  data: Schema.parseJson(ImportContactFromLinkPayloadE),
})

export const DeepLinkImportContactV2 = Schema.Struct({
  ...DeeplinkPayloadVersion.fields,
  type: Schema.Literal(LINK_TYPE_IMPORT_CONTACT_V2),
  ...ImportContactFromLinkPayloadE.fields,
})

export const DeepLinkRequestClubAdmition = Schema.Struct({
  ...DeeplinkPayloadVersion.fields,
  type: Schema.Literal(LINK_TYPE_REQUEST_CLUB_ADMITION),
  ...ClubAdmitionRequest.fields,
})
export type DeepLinkRequestClubAdmition =
  typeof DeepLinkRequestClubAdmition.Type

export const DeepLinkLoadPrPreview = Schema.Struct({
  ...DeeplinkPayloadVersion.fields,
  type: Schema.Literal(LINK_TYPE_LOAD_PR_PREVIEW),
  channel: PreviewChannel,
})

// Only generated on-device (Android conversation shortcuts), never shared.
export const DeepLinkOpenChat = Schema.Struct({
  ...DeeplinkPayloadVersion.fields,
  type: Schema.Literal(LINK_TYPE_OPEN_CHAT),
  inbox: PublicKeyPemBase64,
  sender: PublicKeyPemBase64,
})

export const DeepLinkLegalDocument = Schema.Struct({
  ...DeeplinkPayloadVersion.fields,
  type: Schema.Literal(LINK_TYPE_LEGAL_DOCUMENT),
  document: LegalDocumentType,
})

export const DeepLinkData = parseUrlWithSearchParams(
  Schema.Union(
    DeepLinkGoldenGlasses,
    DeepLinkClubJoin,
    DeepLinkImportContact,
    DeepLinkImportContactV2,
    DeepLinkRequestClubAdmition,
    DeepLinkLoadPrPreview,
    DeepLinkOpenChat,
    DeepLinkLegalDocument
  )
)
export type DeepLinkData = typeof DeepLinkData.Type

const validateLinkVersion = flow(
  Schema.decode(parseUrlWithSearchParams(DeeplinkPayloadVersion)),
  Effect.filterOrFail(
    (versionLink) => {
      if (Option.isNone(versionLink.searchParams.version)) {
        return true
      }
      return compare(versionLink.searchParams.version.value)('<=', version)
    },
    (a) =>
      new DeepLinkMeantForNewerVersionError({
        minimalVersionRequired: Option.getOrUndefined(a.searchParams.version),
      })
  )
)

const VEXL_STAGING_APP_LINK_PREFIX = 'stagingapp.vexl.it://'

function normalizeAppLink(link: string): string {
  return link.startsWith(VEXL_STAGING_APP_LINK_PREFIX)
    ? link.replace(VEXL_STAGING_APP_LINK_PREFIX, `${VEXL_LINK_ORIGIN}/`)
    : link
}

export const isVexlAppLink = (link: string): boolean =>
  normalizeAppLink(link).startsWith(`${VEXL_LINK_ORIGIN}/${VEXL_LINK_PATHNAME}`)

export const parseDeepLink = (
  link: string
): Effect.Effect<
  DeepLinkData,
  InvalidDeepLinkError | DeepLinkMeantForNewerVersionError
> => {
  const normalizedLink = normalizeAppLink(link)

  return Effect.zipRight(
    validateLinkVersion(normalizedLink),
    Schema.decode(DeepLinkData)(normalizedLink)
  ).pipe(
    Effect.catchTag(
      'ParseError',
      (e) => new InvalidDeepLinkError({cause: e, originalLink: link})
    )
  )
}
