import {HttpApi, HttpApiEndpoint, HttpApiGroup} from '@effect/platform/index'
import {
  InvalidNextPageTokenError,
  NotFoundError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {BadShortLivedTokenForErasingUserOnContactServiceError} from '@vexl-next/domain/src/general/ShortLivedTokenForErasingUserOnContactService'
import {
  CommonAndSecurityHeaders,
  ServerSecurityMiddleware,
} from '../../apiSecurity'
import {
  InvalidChallengeError,
  KeyAlreadySetError,
  PublicKeyV2MissingError,
} from '../../challenges/contracts'
import {ChallengeApiGroup} from '../../challenges/specification'
import {CommonHeaders} from '../../commonHeaders'
import {MaxExpectedDailyCall} from '../../MaxExpectedDailyCountAnnotation'
import {NoContentResponse} from '../../NoContentResponse.brand'
import {RateLimitingMiddleware} from '../../rateLimititing'
import {
  AddExtraPhoneNumberRequest,
  AddUserToTheClubRequest,
  AddUserToTheClubResponse,
  CheckExtraPhoneNumberExistsRequest,
  CheckExtraPhoneNumbersRequest,
  CheckExtraPhoneNumbersResponse,
  CheckUserExistsRequest,
  ClubUserLimitExceededError,
  ConvertPhoneNumberHashesToServerHashesRequest,
  ConvertPhoneNumberHashesToServerHashesResponse,
  CreateUserRequest,
  DeactivateClubJoinLinkRequest,
  DeactivateClubJoinLinkResponse,
  EraseUserFromNetworkRequest,
  EraseUserFromNetworkResponse,
  FetchCommonConnectionsPaginatedRequest,
  FetchCommonConnectionsPaginatedResponse,
  FetchMyContactsPaginatedRequest,
  FetchMyContactsPaginatedResponse,
  GenerateClubJoinLinkRequest,
  GenerateClubJoinLinkResponse,
  GetClubContactsRequest,
  GetClubContactsResponse,
  GetClubInfoByAccessCodeRequest,
  GetClubInfoByAccessCodeResponse,
  GetClubInfoRequest,
  GetClubInfoResponse,
  ImportContactsQuotaReachedError,
  ImportContactsRequest,
  ImportContactsResponse,
  InitialImportContactsQuotaReachedError,
  InvalidExtraPhoneNumberProofError,
  InvalidLoginSessionProofError,
  InviteCodeNotFoundError,
  JoinClubRequest,
  JoinClubResponse,
  LeaveClubRequest,
  ListClubLinksRequest,
  ListClubLinksResponse,
  LoggedInOnAnotherDeviceError,
  MAX_PHONE_NUMBERS_PER_ACCOUNT,
  MemberAlreadyInClubError,
  PhoneNumberLimitReachedError,
  RefreshUserRequest,
  RemoveExtraPhoneNumberRequest,
  ReportClubLimitReachedError,
  ReportClubRequest,
  ReportClubResponse,
  RestoreUserRequest,
  SetPublicKeyV2Request,
  UserExistsResponse,
  UserIsNotModeratorError,
  UserNotFoundError,
} from './contracts'

export const CheckUserExistsEndpoint = HttpApiEndpoint.post(
  'checkUserExists',
  '/api/v1/users/check-exists'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setUrlParams(CheckUserExistsRequest)
  .addSuccess(UserExistsResponse)
  .annotate(MaxExpectedDailyCall, 1)

export const CreateUserEndpoint = HttpApiEndpoint.post(
  'createUser',
  '/api/v1/users'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(CreateUserRequest)
  .addSuccess(NoContentResponse, {status: 201})
  .addError(InvalidLoginSessionProofError, {status: 403})
  .annotate(MaxExpectedDailyCall, 1)

export const RefreshUserEndpoint = HttpApiEndpoint.post(
  'refreshUser',
  '/api/v1/users/refresh'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(RefreshUserRequest)
  .addSuccess(NoContentResponse)
  .addError(UserNotFoundError, {status: 404})
  .addError(LoggedInOnAnotherDeviceError, {status: 409})
  .addError(InvalidLoginSessionProofError, {status: 403})
  .annotate(MaxExpectedDailyCall, 1)

export const RestoreUserEndpoint = HttpApiEndpoint.post(
  'restoreUser',
  '/api/v1/users/restore'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(RestoreUserRequest)
  .addSuccess(NoContentResponse)
  .addError(UserNotFoundError, {status: 404})
  .addError(InvalidLoginSessionProofError, {status: 403})
  .annotate(MaxExpectedDailyCall, 1)

// No-op kept so clients up to 26.9.5, which call it when their Expo token
// changes, don't report a 404 to Sentry. TODO https://github.com/vexl-it/vexl/issues/2715
export const UpdateNotificationTokenEndpoint = HttpApiEndpoint.put(
  'updateNotificationToken',
  '/api/v1/users/notification-token'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .addSuccess(NoContentResponse)
  .annotate(MaxExpectedDailyCall, 1)

export const DeleteUserEndpoint = HttpApiEndpoint.del(
  'deleteUser',
  '/api/v1/users/me'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .addSuccess(NoContentResponse)
  .annotate(MaxExpectedDailyCall, 1)

export const AddExtraPhoneNumberEndpoint = HttpApiEndpoint.post(
  'addExtraPhoneNumber',
  '/api/v1/users/me/extra-numbers'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(AddExtraPhoneNumberRequest)
  .addSuccess(NoContentResponse, {status: 201})
  .addError(UserNotFoundError, {status: 404})
  .addError(InvalidExtraPhoneNumberProofError, {status: 403})
  .addError(PhoneNumberLimitReachedError, {status: 400})
  .annotate(MaxExpectedDailyCall, MAX_PHONE_NUMBERS_PER_ACCOUNT)

export const RemoveExtraPhoneNumberEndpoint = HttpApiEndpoint.del(
  'removeExtraPhoneNumber',
  '/api/v1/users/me/extra-numbers'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(RemoveExtraPhoneNumberRequest)
  .addSuccess(NoContentResponse)
  .addError(UserNotFoundError, {status: 404})
  .annotate(MaxExpectedDailyCall, MAX_PHONE_NUMBERS_PER_ACCOUNT)

export const CheckExtraPhoneNumbersEndpoint = HttpApiEndpoint.post(
  'checkExtraPhoneNumbers',
  '/api/v1/users/me/extra-numbers/check'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(CheckExtraPhoneNumbersRequest)
  .addSuccess(CheckExtraPhoneNumbersResponse)
  .addError(UserNotFoundError, {status: 404})
  .annotate(MaxExpectedDailyCall, 10)

export const CheckExtraPhoneNumberExistsEndpoint = HttpApiEndpoint.post(
  'checkExtraPhoneNumberExists',
  '/api/v1/users/me/extra-numbers/check-exists'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(CheckExtraPhoneNumberExistsRequest)
  .addSuccess(UserExistsResponse)
  .addError(InvalidExtraPhoneNumberProofError, {status: 403})
  .annotate(MaxExpectedDailyCall, 10)

export const EraseUserFromNetworkEndpoint = HttpApiEndpoint.del(
  'eraseUserFromNetwork',
  '/api/v1/users/erase'
)
  .setPayload(EraseUserFromNetworkRequest)
  .addSuccess(EraseUserFromNetworkResponse)
  .addError(BadShortLivedTokenForErasingUserOnContactServiceError, {
    status: 400,
  })
  .annotate(MaxExpectedDailyCall, 1)

export const ImportContactsEndpoint = HttpApiEndpoint.post(
  'importContacts',
  '/api/v1/contacts/import/replace'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(ImportContactsRequest)
  .addSuccess(ImportContactsResponse)
  .addError(InitialImportContactsQuotaReachedError, {status: 429})
  .addError(ImportContactsQuotaReachedError, {status: 429})
  .annotate(MaxExpectedDailyCall, 100)

export const FetchMyContactsPaginatedEndpoint = HttpApiEndpoint.get(
  'fetchMyContactsPaginated',
  '/api/v1/contacts/me/paginated'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setUrlParams(FetchMyContactsPaginatedRequest)
  .addSuccess(FetchMyContactsPaginatedResponse)
  .addError(InvalidNextPageTokenError, {status: 400})
  .annotate(MaxExpectedDailyCall, 500)

export const FetchCommonConnectionsPaginatedEndpoint = HttpApiEndpoint.post(
  'fetchCommonConnectionsPaginated',
  '/api/v1/contacts/common/paginated'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(FetchCommonConnectionsPaginatedRequest)
  .addSuccess(FetchCommonConnectionsPaginatedResponse)
  .addError(InvalidNextPageTokenError, {status: 400})
  .annotate(MaxExpectedDailyCall, 500)

export const ConvertPhoneNumberHashesToServerHashesEndpoint =
  HttpApiEndpoint.post(
    'convertPhoneNumberHashesToServerHashes',
    '/api/v1/contacts/convert-to-server-hashes'
  )
    .setPayload(ConvertPhoneNumberHashesToServerHashesRequest)
    .addSuccess(ConvertPhoneNumberHashesToServerHashesResponse)
    .annotate(MaxExpectedDailyCall, 100)

export const GetClubInfoEndpoint = HttpApiEndpoint.post(
  'getClubInfo',
  '/api/v1/clubs/member/get-info'
)
  .setPayload(GetClubInfoRequest)
  .addSuccess(GetClubInfoResponse)
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 500)

export const JoinClubEndpoint = HttpApiEndpoint.post(
  'joinClub',
  '/api/v1/clubs/member/join-club'
)
  .setHeaders(CommonHeaders)
  .setPayload(JoinClubRequest)
  .addSuccess(JoinClubResponse)
  .addError(MemberAlreadyInClubError, {status: 400})
  .addError(InvalidChallengeError, {status: 401})
  .addError(ClubUserLimitExceededError, {status: 429})
  .annotate(MaxExpectedDailyCall, 10)

export const LeaveClubEndpoint = HttpApiEndpoint.post(
  'leaveClub',
  '/api/v1/clubs/member/leave-club'
)
  .setPayload(LeaveClubRequest)
  .addSuccess(NoContentResponse)
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 10)

export const GenerateClubJoinLinkEndpoint = HttpApiEndpoint.post(
  'generateClubJoinLink',
  '/api/v1/clubs/moderator/generate-join-link'
)
  .setPayload(GenerateClubJoinLinkRequest)
  .addSuccess(GenerateClubJoinLinkResponse)
  .addError(InvalidChallengeError, {status: 401})
  .addError(UserIsNotModeratorError, {status: 403})
  .annotate(MaxExpectedDailyCall, 10)

export const DeactivateClubJoinLinkEndpoint = HttpApiEndpoint.del(
  'deactivateClubJoinLink',
  '/api/v1/clubs/moderator/deactivate-join-link'
)
  .setPayload(DeactivateClubJoinLinkRequest)
  .addSuccess(DeactivateClubJoinLinkResponse)
  .addError(InviteCodeNotFoundError, {status: 400})
  .addError(InvalidChallengeError, {status: 401})
  .addError(UserIsNotModeratorError, {status: 403})
  .annotate(MaxExpectedDailyCall, 10)

export const AddUserToTheClubEndpint = HttpApiEndpoint.post(
  'addUserToTheClub',
  '/api/v1/clubs/moderator/add-user-to-club'
)
  .setPayload(AddUserToTheClubRequest)
  .addSuccess(AddUserToTheClubResponse)
  .addError(MemberAlreadyInClubError, {status: 400})
  .addError(InvalidChallengeError, {status: 401})
  .addError(UserIsNotModeratorError, {status: 403})
  .addError(ClubUserLimitExceededError, {status: 429})
  .annotate(MaxExpectedDailyCall, 1000)

export const ListClubLinksEndpoint = HttpApiEndpoint.post(
  'listClubLinks',
  '/api/v1/clubs/moderator/list-links'
)
  .setPayload(ListClubLinksRequest)
  .addSuccess(ListClubLinksResponse)
  .addError(InvalidChallengeError, {status: 401})
  .addError(UserIsNotModeratorError, {status: 403})
  .annotate(MaxExpectedDailyCall, 100)

export const SetPublicKeyV2Endpoint = HttpApiEndpoint.put(
  'setPublicKeyV2',
  '/api/v1/clubs/member/set-public-key-v2'
)
  .setHeaders(CommonHeaders)
  .setPayload(SetPublicKeyV2Request)
  .addError(InvalidChallengeError, {status: 401})
  .addError(PublicKeyV2MissingError, {status: 400})
  .addError(KeyAlreadySetError, {status: 400})
  .addError(NotFoundError, {status: 404})
  .addSuccess(NoContentResponse)
  .annotate(MaxExpectedDailyCall, 1000)

export const GetClubContactsEndpoint = HttpApiEndpoint.post(
  'getClubContacts',
  '/api/v1/clubs/member/get-contacts'
)
  .setHeaders(CommonHeaders)
  .setPayload(GetClubContactsRequest)
  .addSuccess(GetClubContactsResponse)
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 500)

export const GetClubInfoByAccessCodeEndpoint = HttpApiEndpoint.post(
  'getClubInfoByAccessCode',
  '/api/v1/clubs/member/get-info-by-access-code'
)
  .setPayload(GetClubInfoByAccessCodeRequest)
  .addSuccess(GetClubInfoByAccessCodeResponse)
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 100)

export const ReportClubEndpoint = HttpApiEndpoint.post(
  'reportClub',
  '/api/v1/clubs/member/report-club'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(ReportClubRequest)
  .addSuccess(ReportClubResponse)
  .addError(InvalidChallengeError, {status: 401})
  .addError(ReportClubLimitReachedError, {status: 429})
  .annotate(MaxExpectedDailyCall, 10)

const UserApiGroup = HttpApiGroup.make('User')
  .add(CheckUserExistsEndpoint)
  .add(CreateUserEndpoint)
  .add(RefreshUserEndpoint)
  .add(RestoreUserEndpoint)
  .add(UpdateNotificationTokenEndpoint)
  .add(DeleteUserEndpoint)
  .add(AddExtraPhoneNumberEndpoint)
  .add(RemoveExtraPhoneNumberEndpoint)
  .add(CheckExtraPhoneNumbersEndpoint)
  .add(CheckExtraPhoneNumberExistsEndpoint)
  .add(EraseUserFromNetworkEndpoint)

const ContactApiGroup = HttpApiGroup.make('Contact')
  .add(ImportContactsEndpoint)
  .add(ConvertPhoneNumberHashesToServerHashesEndpoint)
  .add(FetchMyContactsPaginatedEndpoint)
  .add(FetchCommonConnectionsPaginatedEndpoint)

const ClubsMemberApiGroup = HttpApiGroup.make('ClubsMember')
  .add(GetClubInfoEndpoint)
  .add(JoinClubEndpoint)
  .add(LeaveClubEndpoint)
  .add(GetClubContactsEndpoint)
  .add(GetClubInfoByAccessCodeEndpoint)
  .add(ReportClubEndpoint)
  .add(SetPublicKeyV2Endpoint)

const ClubsModeratorApiGroup = HttpApiGroup.make('ClubsModerator')
  .add(GenerateClubJoinLinkEndpoint)
  .add(DeactivateClubJoinLinkEndpoint)
  .add(AddUserToTheClubEndpint)
  .add(ListClubLinksEndpoint)

export const ContactApiSpecification = HttpApi.make('Contact API')
  .add(UserApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(ContactApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(ClubsMemberApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(ClubsModeratorApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(ChallengeApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .addError(NotFoundError, {status: 404})
  .addError(UnexpectedServerError, {status: 500})
