import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {PublicKeyV2} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {
  ClubAdminInfo,
  ClubAdmitionRequest,
  ClubCode,
  ClubInfo,
  ClubInfoAdminInput,
  ClubInfoForUser,
  ClubLinkInfo,
  ClubUuid,
} from '@vexl-next/domain/src/general/clubs'
import {
  E164PhoneNumber,
  E164PhoneNumberUnsafe,
} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {LoginSessionId} from '@vexl-next/domain/src/general/LoginSessionId.brand'
import {VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {ConnectionLevel, OfferId} from '@vexl-next/domain/src/general/offers'
import {SERVER_HASH_PREFIX} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {ServerToClientHashedNumber} from '@vexl-next/domain/src/general/ServerToClientHashedNumber'
import {ShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {ShortLivedTokenForErasingUserOnContactService} from '@vexl-next/domain/src/general/ShortLivedTokenForErasingUserOnContactService'
import {Base64String} from '@vexl-next/domain/src/utility/Base64String.brand'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {BooleanFromString} from '@vexl-next/generic-utils/src/effect-helpers/BooleanFromString'
import {EcdsaSignature} from '@vexl-next/generic-utils/src/effect-helpers/EcdsaSignature.brand'
import {Schema, String} from 'effect'
import {RequestBaseWithChallenge} from '../../challenges/contracts'
import {NoContentResponse} from '../../NoContentResponse.brand'
import {
  createPageResponse,
  PageRequest,
  PageRequestMeta,
  PageResponse,
} from '../../Pagination.brand'

export class InboxDoesNotExistError extends Schema.TaggedError<InboxDoesNotExistError>(
  'InboxDoesNotExist'
)('InboxDoesNotExist', {
  status: Schema.optionalWith(Schema.Literal(404), {default: () => 404}),
  code: Schema.optionalWith(Schema.Literal('100101'), {
    default: () => '100101',
  }),
}) {}

export class ForbiddenMessageTyperror extends Schema.TaggedError<ForbiddenMessageTyperror>(
  'ForbiddenMessageTyperror'
)('ForbiddenMessageTyperror', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
}) {}

export class InitialImportContactsQuotaReachedError extends Schema.TaggedError<InitialImportContactsQuotaReachedError>(
  'InitialImportContactsQuotaReachedError'
)('InitialImportContactsQuotaReachedError', {
  status: Schema.optionalWith(Schema.Literal(429), {default: () => 429}),
}) {}

export class ImportContactsQuotaReachedError extends Schema.TaggedError<ImportContactsQuotaReachedError>(
  'ImportContactsQuotaReachedError'
)('ImportContactsQuotaReachedError', {
  status: Schema.optionalWith(Schema.Literal(429), {default: () => 429}),
}) {}

const CommonConnectionsForUserFromApi = Schema.Struct({
  publicKey: Schema.Union(PublicKeyPemBase64, PublicKeyV2),
  common: Schema.Struct({
    hashes: Schema.Array(ServerToClientHashedNumber),
    verifiedHashes: Schema.Array(ServerToClientHashedNumber),
  }),
})

export class UserNotFoundError extends Schema.TaggedError<UserNotFoundError>(
  'UserNotFoundError'
)('UserNotFoundError', {
  status: Schema.optionalWith(Schema.Literal(404), {default: () => 404}),
  code: Schema.optionalWith(Schema.Literal('100101'), {
    default: () => '100101',
  }),
}) {}

export class LoggedInOnAnotherDeviceError extends Schema.TaggedError<LoggedInOnAnotherDeviceError>(
  'LoggedInOnAnotherDeviceError'
)('LoggedInOnAnotherDeviceError', {
  status: Schema.optionalWith(Schema.Literal(409), {default: () => 409}),
}) {}

export class InvalidLoginSessionProofError extends Schema.TaggedError<InvalidLoginSessionProofError>(
  'InvalidLoginSessionProofError'
)('InvalidLoginSessionProofError', {
  status: Schema.optionalWith(Schema.Literal(403), {default: () => 403}),
}) {}

/**
 * Session headers can be replayed, so a request setting the login session id
 * also proves it holds the session private key: an ECDSA signature by the
 * session's V1 key over `loginSessionProofMessage`.
 */
export const LoginSessionProof = Schema.Struct({
  signedAt: UnixMilliseconds,
  signature: EcdsaSignature,
})
export type LoginSessionProof = typeof LoginSessionProof.Type

export const loginSessionProofMessage = ({
  loginSessionId,
  signedAt,
}: {
  loginSessionId: LoginSessionId
  signedAt: UnixMilliseconds
}): string => `vexl-login-session-v1:${loginSessionId}:${signedAt}`

export const CreateUserRequest = Schema.Struct({
  vexlNotificationToken: Schema.optionalWith(VexlNotificationToken, {
    as: 'Option',
    nullable: true,
  }),
  // V2 public key for cryptobox - optional for backward compatibility
  publicKeyV2: Schema.optionalWith(PublicKeyV2, {
    as: 'Option',
  }),
  // Optional for backward compatibility with clients older than 26.11.2
  loginSessionId: Schema.optional(LoginSessionId),
  // Required with loginSessionId
  loginSessionProof: Schema.optional(LoginSessionProof),
})
export type CreateUserRequest = Schema.Schema.Type<typeof CreateUserRequest>

export const RefreshUserRequest = Schema.Struct({
  offersAlive: Schema.Boolean,
  vexlNotificationToken: Schema.optionalWith(VexlNotificationToken, {
    as: 'Option',
  }),
  // Optional for backward compatibility with clients older than 26.11.2
  loginSessionId: Schema.optional(LoginSessionId),
  // Required with loginSessionId
  loginSessionProof: Schema.optional(LoginSessionProof),
  analyticsConsent: Schema.optionalWith(Schema.Boolean, {
    default: () => false,
  }),
})
export type RefreshUserRequest = Schema.Schema.Type<typeof RefreshUserRequest>

export const RestoreUserRequest = Schema.Struct({
  loginSessionId: LoginSessionId,
  loginSessionProof: LoginSessionProof,
  vexlNotificationToken: Schema.optionalWith(VexlNotificationToken, {
    as: 'Option',
  }),
})
export type RestoreUserRequest = typeof RestoreUserRequest.Type

const ClientHashedPhoneNumber = HashedPhoneNumber.pipe(
  Schema.filter((hash) => !String.startsWith(SERVER_HASH_PREFIX)(hash), {
    message: () => 'Server hashes are not accepted',
  })
)

// The main number plus its extra numbers
export const MAX_PHONE_NUMBERS_PER_ACCOUNT = 5

export class PhoneNumberLimitReachedError extends Schema.TaggedError<PhoneNumberLimitReachedError>(
  'PhoneNumberLimitReachedError'
)('PhoneNumberLimitReachedError', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
}) {}

export class InvalidExtraPhoneNumberProofError extends Schema.TaggedError<InvalidExtraPhoneNumberProofError>(
  'InvalidExtraPhoneNumberProofError'
)('InvalidExtraPhoneNumberProofError', {
  status: Schema.optionalWith(Schema.Literal(403), {default: () => 403}),
}) {}

export const AddExtraPhoneNumberRequest = Schema.Struct({
  token: ShortLivedTokenForAddingExtraPhoneNumber,
})
export type AddExtraPhoneNumberRequest = typeof AddExtraPhoneNumberRequest.Type

export const CheckExtraPhoneNumberExistsRequest = Schema.Struct({
  token: ShortLivedTokenForAddingExtraPhoneNumber,
  notifyExistingUserAboutLogin: Schema.Boolean,
})
export type CheckExtraPhoneNumberExistsRequest =
  typeof CheckExtraPhoneNumberExistsRequest.Type

export const RemoveExtraPhoneNumberRequest = Schema.Struct({
  hash: ClientHashedPhoneNumber,
})
export type RemoveExtraPhoneNumberRequest =
  typeof RemoveExtraPhoneNumberRequest.Type

export const CheckExtraPhoneNumbersRequest = Schema.Struct({
  hashes: Schema.Array(ClientHashedPhoneNumber).pipe(
    Schema.maxItems(MAX_PHONE_NUMBERS_PER_ACCOUNT - 1)
  ),
})
export type CheckExtraPhoneNumbersRequest =
  typeof CheckExtraPhoneNumbersRequest.Type

export const CheckExtraPhoneNumbersResponse = Schema.Struct({
  // The requested hashes that still belong to the account
  attachedHashes: Schema.Array(HashedPhoneNumber),
})
export type CheckExtraPhoneNumbersResponse =
  typeof CheckExtraPhoneNumbersResponse.Type

export const ImportContactsRequest = Schema.Struct({
  contacts: Schema.Array(ClientHashedPhoneNumber),
  replace: Schema.optionalWith(Schema.Boolean, {default: () => true}),
})
export type ImportContactsRequest = typeof ImportContactsRequest.Type

export const ImportContactsResponse = Schema.Struct({
  imported: Schema.Boolean,
  phoneNumberHashesToServerToClientHash: Schema.Array(
    Schema.Struct({
      hashedNumber: HashedPhoneNumber,
      serverToClientHash: ServerToClientHashedNumber,
    })
  ),
  message: Schema.optional(Schema.String),
})

export type ImportContactsResponse = typeof ImportContactsResponse.Type

export const FetchMyContactsRequest = Schema.Struct({
  ...PageRequest.fields,
  level: ConnectionLevel,
})
export type FetchMyContactsRequest = typeof FetchMyContactsRequest.Type

export const FetchMyContactsResponse = Schema.Struct({
  ...PageResponse.fields,
  items: Schema.Array(
    Schema.Struct({
      publicKey: PublicKeyPemBase64,
      publicKeyV2: Schema.optionalWith(PublicKeyV2, {as: 'Option'}),
    })
  ),
})
export type FetchMyContactsResponse = typeof FetchMyContactsResponse.Type

export const FetchMyContactsPaginatedRequest = Schema.Struct({
  ...PageRequestMeta.fields,
  level: ConnectionLevel.pipe(Schema.pickLiteral('FIRST', 'SECOND')),
})

export type FetchMyContactsPaginatedRequest =
  typeof FetchMyContactsPaginatedRequest.Type

export const FetchMyContactsPaginatedResponse = createPageResponse(
  Schema.Union(PublicKeyPemBase64, PublicKeyV2)
)
export type FetchMyContactsPaginatedResponse =
  typeof FetchMyContactsPaginatedResponse.Type

export const FetchCommonConnectionsPaginatedRequest = Schema.Struct({
  ...PageRequestMeta.fields,
  publicKeys: Schema.Array(Schema.Union(PublicKeyPemBase64, PublicKeyV2)),
})
export type FetchCommonConnectionsPaginatedRequest =
  typeof FetchCommonConnectionsPaginatedRequest.Type

export const FetchCommonConnectionsPaginatedResponse = createPageResponse(
  CommonConnectionsForUserFromApi
)
export type FetchCommonConnectionsPaginatedResponse =
  typeof FetchCommonConnectionsPaginatedResponse.Type

export const CheckUserExistsRequest = Schema.Struct({
  notifyExistingUserAboutLogin: BooleanFromString,
})
export type CheckUserExistsRequest = typeof CheckUserExistsRequest.Type

export const UserExistsResponse = Schema.Struct({
  exists: Schema.Boolean,
})
export type UserExistsResponse = Schema.Schema.Type<typeof UserExistsResponse>

export const HashDataWithValidation = Schema.Struct({})

export const HashWithSignature = Schema.Struct({
  hash: HashedPhoneNumber,
  signature: EcdsaSignature,
})

// ---------
//   Clubs 👇
// ---------
export class ClubAlreadyExistsError extends Schema.TaggedError<ClubAlreadyExistsError>(
  'ClubAlreadyExistsError'
)('ClubAlreadyExistsError', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
}) {}

export class ClubCannotBeReactivatedError extends Schema.TaggedError<ClubCannotBeReactivatedError>(
  'ClubCannotBeReactivatedError'
)('ClubCannotBeReactivatedError', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
  reactivationBlockedReason: Schema.Literal(
    'PAST_VALIDITY',
    'REPORT_LIMIT_REACHED'
  ),
}) {}

export class ClubUserLimitExceededError extends Schema.TaggedError<ClubUserLimitExceededError>(
  'ClubUserLimitExceededError'
)('ClubUserLimitExceededError', {
  status: Schema.optionalWith(Schema.Literal(429), {default: () => 429}),
}) {}

export const CreateClubRequest = Schema.Struct({
  club: ClubInfoAdminInput,
})
export type CreateClubRequest = typeof CreateClubRequest.Type

export const CreateClubResponse = Schema.Struct({
  clubInfo: ClubInfo,
})
export type CreateClubResponse = Schema.Schema.Type<typeof CreateClubResponse>

export const GenerateInviteLinkForAdminRequest = Schema.Struct({
  clubUuid: ClubUuid,
})
export type GenerateInviteLinkForAdminRequest =
  typeof GenerateInviteLinkForAdminRequest.Type

export const GenerateInviteLinkForAdminResponse = Schema.Struct({
  clubUuid: ClubUuid,
  link: ClubLinkInfo,
})
export type GenerateInviteLinkForAdminResponse =
  typeof GenerateInviteLinkForAdminResponse.Type

export const ModifyClubRequest = Schema.Struct({
  clubInfo: ClubInfoAdminInput,
})
export type ModifyClubRequest = typeof ModifyClubRequest.Type

export const ModifyClubResponse = Schema.Struct({
  clubInfo: ClubInfo,
})
export type ModifyClubResponse = typeof ModifyClubResponse.Type

export const ListClubsResponse = Schema.Struct({
  clubs: Schema.Array(ClubAdminInfo),
})

export type ListClubsResponse = typeof ListClubsResponse.Type

export const ClubMemberCountChangeItem = Schema.Struct({
  day: Schema.DateFromString,
  joinedCount: Schema.Int,
  leftCount: Schema.Int,
})
export type ClubMemberCountChangeItem = typeof ClubMemberCountChangeItem.Type

export const GetClubStatsRequest = Schema.Struct({clubUuid: ClubUuid})
export type GetClubStatsRequest = typeof GetClubStatsRequest.Type

export const GetClubStatsResponse = Schema.Struct({
  membersCount: Schema.Int,
  changes: Schema.Array(ClubMemberCountChangeItem),
})
export type GetClubStatsResponse = typeof GetClubStatsResponse.Type

export const ReactivateClubRequest = Schema.Struct({
  clubUuid: ClubUuid,
})
export type ReactivateClubRequest = typeof ReactivateClubRequest.Type

export const ReactivateClubResponse = Schema.Struct({
  clubInfo: ClubAdminInfo,
})
export type ReactivateClubResponse = typeof ReactivateClubResponse.Type

export class S3ServiceError extends Schema.TaggedError<S3ServiceError>(
  'S3ServiceError'
)('S3ServiceError', {
  status: Schema.optionalWith(Schema.Literal(502), {default: () => 502}),
  message: Schema.optional(Schema.String),
}) {}

export const ImageExtension = Schema.Literal('png', 'jpg', 'jpeg')
export type ImageExtension = Schema.Schema.Type<typeof ImageExtension>

export const RequestClubImageUploadRequest = Schema.Struct({
  fileExtension: ImageExtension,
})
export type RequestClubImageUploadRequest =
  typeof RequestClubImageUploadRequest.Type

export const RequestClubImageUploadResponse = Schema.Struct({
  presignedUrl: Schema.NonEmptyString,
  s3Key: Schema.NonEmptyString,
  contentType: Schema.NonEmptyString,
  expiresIn: Schema.Number,
})
export type RequestClubImageUploadResponse =
  typeof RequestClubImageUploadResponse.Type

export class MemberAlreadyInClubError extends Schema.TaggedError<MemberAlreadyInClubError>(
  'MemberAlreadyInClubError'
)('MemberAlreadyInClubError', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
}) {}

export const GetClubInfoRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  vexlNotificationToken: Schema.optionalWith(VexlNotificationToken, {
    as: 'Option',
  }),
  // Club-specific V2 public key - updates on each fetch
  publicKeyV2: Schema.optionalWith(PublicKeyV2, {
    as: 'Option',
  }),
})

export type GetClubInfoRequest = typeof GetClubInfoRequest.Type

export const GetClubInfoResponse = Schema.Struct({
  clubInfoForUser: ClubInfoForUser,
})

export const JoinClubRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  code: ClubCode,
  vexlNotificationToken: Schema.optionalWith(VexlNotificationToken, {
    as: 'Option',
  }),
  contactsImported: Schema.Boolean,
  // Club-specific V2 public key
  publicKeyV2: Schema.optionalWith(PublicKeyV2, {
    as: 'Option',
  }),
})
export type JoinClubRequest = typeof JoinClubRequest.Type

export const JoinClubResponse = Schema.Struct({
  clubInfoForUser: ClubInfoForUser,
})
export type JoinClubResponse = typeof JoinClubResponse.Type

export const LeaveClubRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  clubUuid: ClubUuid,
})
export type LeaveClubRequest = typeof LeaveClubRequest.Type

export class UserIsNotModeratorError extends Schema.TaggedError<UserIsNotModeratorError>(
  'UserIsNotModeratorError'
)('UserIsNotModeratorError', {
  status: Schema.optionalWith(Schema.Literal(403), {default: () => 403}),
}) {}

export const GenerateClubJoinLinkRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  clubUuid: ClubUuid,
})
export type GenerateClubJoinLinkRequest =
  typeof GenerateClubJoinLinkRequest.Type

export const GenerateClubJoinLinkResponse = Schema.Struct({
  clubUuid: ClubUuid,
  codeInfo: ClubLinkInfo,
})

export type GenerateClubJoinLinkResponse =
  typeof GenerateClubJoinLinkResponse.Type

export class InviteCodeNotFoundError extends Schema.TaggedError<InviteCodeNotFoundError>(
  'InviteCodeNotFoundError'
)('InviteCodeNotFoundError', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
}) {}

export const DeactivateClubJoinLinkRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  clubUuid: ClubUuid,
  code: ClubCode,
})

export const DeactivateClubJoinLinkResponse = Schema.Struct({
  clubUuid: ClubUuid,
  deactivatedCode: ClubCode,
})
export type DeactivateClubJoinLinkResponse =
  typeof DeactivateClubJoinLinkResponse.Type

export type DeactivateClubJoinLinkRequest =
  typeof DeactivateClubJoinLinkRequest.Type

export const AddUserToTheClubRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  clubUuid: ClubUuid,
  adminitionRequest: ClubAdmitionRequest,
})
export type AddUserToTheClubRequest = typeof AddUserToTheClubRequest.Type

export const AddUserToTheClubResponse = Schema.Struct({
  newCount: Schema.Number,
})
export type AddUserToTheClubResponse = typeof AddUserToTheClubResponse.Type

export const ListClubLinksRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  clubUuid: ClubUuid,
})
export type ListClubLinksRequest = typeof ListClubLinksRequest.Type

export const ListClubLinksResponse = Schema.Struct({
  clubUuid: ClubUuid,
  links: Schema.Array(ClubLinkInfo),
})
export type ListClubLinksResponse = typeof ListClubLinksResponse.Type
export const SetPublicKeyV2Request = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  clubUuid: ClubUuid,
})
export type SetPublicKeyV2Request = typeof SetPublicKeyV2Request.Type

export const GetClubContactsRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  clubUuid: ClubUuid,
})

export type GetClubContactsRequest = typeof GetClubContactsRequest.Type

export const GetClubContactsResponse = Schema.Struct({
  clubUuid: ClubUuid,
  items: Schema.Array(Schema.Union(PublicKeyPemBase64, PublicKeyV2)),
})

export type GetClubContactsResponse = typeof GetClubContactsResponse.Type

export const GetClubInfoByAccessCodeRequest = Schema.Struct({
  ...RequestBaseWithChallenge.fields,
  code: ClubCode,
})

export type GetClubInfoByAccessCodeRequest =
  typeof GetClubInfoByAccessCodeRequest.Type

export const GetClubInfoByAccessCodeResponse = Schema.Struct({
  club: ClubInfo,
  isModerator: Schema.Boolean,
})

export class ReportClubLimitReachedError extends Schema.TaggedError<ReportClubLimitReachedError>(
  'ReportClubLimitReachedError'
)('ReportClubLimitReachedError', {
  status: Schema.optionalWith(Schema.Literal(400), {default: () => 400}),
}) {}

export const ReportClubRequest = Schema.Struct({
  offerId: OfferId,
  clubUuid: ClubUuid,
  ...RequestBaseWithChallenge.fields,
})
export type ReportClubRequest = Schema.Schema.Type<typeof ReportClubRequest>

export const ReportClubResponse = NoContentResponse

export const EraseUserFromNetworkRequest = Schema.Struct({
  token: ShortLivedTokenForErasingUserOnContactService,
})
export type EraseUserFromNetworkRequest =
  typeof EraseUserFromNetworkRequest.Type

export const EraseUserFromNetworkResponse = Schema.Struct({
  erased: Schema.Literal('ok'),
})
export type EraseUserFromNetworkResponse =
  typeof EraseUserFromNetworkResponse.Type

export const ConvertPhoneNumberHashesToServerHashesRequest = Schema.Struct({
  hashedPhoneNumbers: Schema.Array(ClientHashedPhoneNumber),
})
export type ConvertPhoneNumberHashesToServerHashesRequest =
  typeof ConvertPhoneNumberHashesToServerHashesRequest.Type

export const ConvertPhoneNumberHashesToServerHashesResponse = Schema.Struct({
  result: Schema.Array(
    Schema.Struct({
      hashedNumber: HashedPhoneNumber,
      serverToClientHash: ServerToClientHashedNumber,
    })
  ),
})
export type ConvertPhoneNumberHashesToServerHashesResponse =
  typeof ConvertPhoneNumberHashesToServerHashesResponse.Type

// ------------------
//   Banned numbers 👇
// ------------------
export const MAX_BANNED_NUMBERS_BATCH_SIZE = 1000

export const BannedNumberId = Schema.BigInt.pipe(Schema.brand('BannedNumberId'))
export type BannedNumberId = typeof BannedNumberId.Type

export const BannedNumberNote = Schema.String.pipe(Schema.maxLength(500))

export const BannedNumberAdminInfo = Schema.Struct({
  id: BannedNumberId,
  // Not revalidated - a number valid when banned may be rejected by newer
  // phone number metadata, and that must not break listing.
  phoneNumber: E164PhoneNumberUnsafe,
  note: Schema.NullOr(BannedNumberNote),
  createdAt: Schema.Date,
})
export type BannedNumberAdminInfo = typeof BannedNumberAdminInfo.Type

export const ListBannedNumbersRequest = Schema.Struct({
  search: Schema.optional(Schema.String),
  limit: Schema.Int.pipe(Schema.between(1, 100)),
  nextPageToken: Schema.optional(Base64String),
})
export type ListBannedNumbersRequest = typeof ListBannedNumbersRequest.Type

export const ListBannedNumbersResponse = createPageResponse(
  BannedNumberAdminInfo
)
export type ListBannedNumbersResponse = typeof ListBannedNumbersResponse.Type

export const BannedNumberToAdd = Schema.Struct({
  phoneNumber: E164PhoneNumber,
  note: Schema.optional(BannedNumberNote),
})
export type BannedNumberToAdd = typeof BannedNumberToAdd.Type

export const AddBannedNumbersRequest = Schema.Struct({
  numbers: Schema.Array(BannedNumberToAdd).pipe(
    Schema.minItems(1),
    Schema.maxItems(MAX_BANNED_NUMBERS_BATCH_SIZE)
  ),
})
export type AddBannedNumbersRequest = typeof AddBannedNumbersRequest.Type

export const AddBannedNumbersResponse = Schema.Struct({
  addedCount: Schema.Int,
  alreadyBannedCount: Schema.Int,
})
export type AddBannedNumbersResponse = typeof AddBannedNumbersResponse.Type

export class BannedNumbersMonthlyLimitReachedError extends Schema.TaggedError<BannedNumbersMonthlyLimitReachedError>(
  'BannedNumbersMonthlyLimitReachedError'
)('BannedNumbersMonthlyLimitReachedError', {
  monthlyLimit: Schema.Int,
  remainingThisMonth: Schema.Int,
  status: Schema.optionalWith(Schema.Literal(429), {default: () => 429}),
}) {}

export const DeleteBannedNumberPath = Schema.Struct({id: BannedNumberId})

export const TestHashingSpeedRequest = Schema.Struct({
  iterations: Schema.Number,
  numberOfElements: Schema.Number,
})
export type TestHashingSpeedRequest = typeof TestHashingSpeedRequest.Type

export const TestHashingSpeedResponse = Schema.Struct({
  durationMs: Schema.Number,
})
export type TestHashingSpeedResponse = typeof TestHashingSpeedResponse.Type
