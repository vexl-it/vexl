import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  OpenApi,
} from '@effect/platform/index'
import {
  NotFoundError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {
  CommonAndSecurityHeaders,
  ServerSecurityMiddleware,
} from '../../apiSecurity'
import {InvalidChallengeError} from '../../challenges/contracts'
import {ChallengeApiGroup} from '../../challenges/specification'
import {CommonHeaders} from '../../commonHeaders'
import {MaxExpectedDailyCall} from '../../MaxExpectedDailyCountAnnotation'
import {RateLimitingMiddleware} from '../../rateLimititing'
import {
  ForbiddenMessageTyperror,
  InboxDoesNotExistError,
} from '../contact/contracts'
import {
  ApproveRequestRequest,
  ApproveRequestResponse,
  BlockInboxRequest,
  BlockInboxResponse,
  CancelApprovalRequest,
  CancelApprovalResponse,
  CancelApprovalV2Request,
  CheckInboxesExistRequest,
  CheckInboxesExistResponse,
  CreateInboxRequest,
  CreateInboxResponse,
  DeleteInboxRequest,
  DeleteInboxResponse,
  DeleteInboxesRequest,
  DeleteInboxesResponse,
  DeletePulledMessagesRequest,
  DeletePulledMessagesResponse,
  LeaveChatRequest,
  LeaveChatResponse,
  ReceiverInboxDoesNotExistError,
  RequestApprovalRequest,
  RequestApprovalResponse,
  RequestApprovalV2Request,
  RequestChatImageUploadRequest,
  RequestChatImageUploadResponse,
  RetrieveMessagesRequest,
  RetrieveMessagesResponse,
  SendMessageRequest,
  SendMessageResponse,
  SendMessagesRequest,
  SendMessagesResponse,
  SenderInboxDoesNotExistError,
  UpdateInboxRequest,
  UpdateInboxResponse,
} from './contracts'

export const UpdateInboxEndpoint = HttpApiEndpoint.put(
  'updateInbox',
  '/api/v1/inboxes'
)
  .annotate(OpenApi.Deprecated, true)
  .annotate(
    OpenApi.Description,
    'Not needed anymore since chat service does not sent fcm messages and does not collect fcm tokens anymore'
  )
  .setPayload(UpdateInboxRequest)
  .addSuccess(UpdateInboxResponse)
  .annotate(MaxExpectedDailyCall, 10)

export const CreateInboxEndpoint = HttpApiEndpoint.post(
  'createInbox',
  '/api/v1/inboxes'
)
  .setHeaders(CommonHeaders)
  .setPayload(CreateInboxRequest)
  .addSuccess(CreateInboxResponse)
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 100)

// No security headers nor challenge on purpose - the server must not be able
// to link the checked inboxes to a user.
export const CheckInboxesExistEndpoint = HttpApiEndpoint.post(
  'checkInboxesExist',
  '/api/v1/inboxes/exist'
)
  .setHeaders(CommonHeaders)
  .setPayload(CheckInboxesExistRequest)
  .addSuccess(CheckInboxesExistResponse)
  .annotate(MaxExpectedDailyCall, 10)

export const DeleteInboxEndpoint = HttpApiEndpoint.del(
  'deleteInbox',
  '/api/v1/inboxes'
)
  .setPayload(DeleteInboxRequest)
  .addSuccess(DeleteInboxResponse)
  .addError(InvalidChallengeError, {status: 401})
  .addError(InboxDoesNotExistError, {status: 404})
  .annotate(MaxExpectedDailyCall, 100)

export const DeletePulledMessagesEndpoint = HttpApiEndpoint.del(
  'deletePulledMessages',
  '/api/v1/inboxes/messages'
)
  .setHeaders(CommonHeaders)
  .setPayload(DeletePulledMessagesRequest)
  .addSuccess(DeletePulledMessagesResponse)
  .addError(InvalidChallengeError, {status: 401})
  .addError(InboxDoesNotExistError, {status: 404})
  .annotate(MaxExpectedDailyCall, 5000)

export const BlockInboxEndpoint = HttpApiEndpoint.put(
  'blockInbox',
  '/api/v1/inboxes/block'
)
  .setPayload(BlockInboxRequest)
  .addSuccess(BlockInboxResponse)
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 50)

export const RequestApprovalEndpoint = HttpApiEndpoint.post(
  'requestApproval',
  '/api/v1/inboxes/approval/request'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(RequestApprovalRequest)
  .addSuccess(RequestApprovalResponse)
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .annotate(MaxExpectedDailyCall, 50)

export const RequestApprovalV2Endpoint = HttpApiEndpoint.post(
  'requestApprovalV2',
  '/api/v2/inboxes/approval/request'
)
  .setHeaders(CommonHeaders)
  .setPayload(RequestApprovalV2Request)
  .addSuccess(RequestApprovalResponse)
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 50)

export const CancelRequestApprovalEndpoint = HttpApiEndpoint.post(
  'cancelRequestApproval',
  '/api/v1/inboxes/approval/cancel'
)
  .setHeaders(CommonAndSecurityHeaders)
  .middleware(ServerSecurityMiddleware)
  .setPayload(CancelApprovalRequest)
  .addSuccess(CancelApprovalResponse)
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 50)

export const CancelRequestApprovalV2Endpoint = HttpApiEndpoint.post(
  'cancelRequestApprovalV2',
  '/api/v2/inboxes/approval/cancel'
)
  .setHeaders(CommonHeaders)
  .setPayload(CancelApprovalV2Request)
  .addSuccess(CancelApprovalResponse)
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 50)

export const ApproveRequestEndpoint = HttpApiEndpoint.post(
  'approveRequest',
  '/api/v1/inboxes/approval/confirm'
)
  .setHeaders(CommonHeaders)
  .setPayload(ApproveRequestRequest)
  .addSuccess(ApproveRequestResponse)
  .addError(InvalidChallengeError, {status: 401})
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .annotate(MaxExpectedDailyCall, 50)

export const DeleteInboxesEndpoint = HttpApiEndpoint.del(
  'deleteInboxes',
  '/api/v1/inboxes/batch'
)
  .annotate(OpenApi.Deprecated, true)
  .setPayload(DeleteInboxesRequest)
  .addSuccess(DeleteInboxesResponse)
  .addError(InvalidChallengeError, {status: 401})
  .addError(InboxDoesNotExistError, {status: 404})
  .annotate(MaxExpectedDailyCall, 10)

export const LeaveChatEndpoint = HttpApiEndpoint.post(
  'leaveChat',
  '/api/v1/inboxes/leave-chat'
)
  .setHeaders(CommonHeaders)
  .setPayload(LeaveChatRequest)
  .addSuccess(LeaveChatResponse)
  .addError(InvalidChallengeError, {status: 401})
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .annotate(MaxExpectedDailyCall, 50)

export const RetrieveMessagesEndpoint = HttpApiEndpoint.put(
  'retrieveMessages',
  '/api/v1/inboxes/messages'
)
  .setHeaders(CommonHeaders)
  .setPayload(RetrieveMessagesRequest)
  .addSuccess(RetrieveMessagesResponse)
  .addError(InboxDoesNotExistError, {status: 404})
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 5000)

export const SendMessageEndpoint = HttpApiEndpoint.post(
  'sendMessage',
  '/api/v1/inboxes/messages'
)
  .setHeaders(CommonHeaders)
  .setPayload(SendMessageRequest)
  .addSuccess(SendMessageResponse)
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .addError(ForbiddenMessageTyperror, {status: 400})
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 5000)

export const SendMessagesEndpoint = HttpApiEndpoint.post(
  'sendMessages',
  '/api/v1/inboxes/messages/batch'
)
  .annotate(OpenApi.Deprecated, true)
  .setHeaders(CommonHeaders)
  .setPayload(SendMessagesRequest)
  .addSuccess(SendMessagesResponse)
  .addError(ReceiverInboxDoesNotExistError, {status: 404})
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .addError(ForbiddenMessageTyperror, {status: 400})
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 10)

export const RequestChatImageUploadEndpoint = HttpApiEndpoint.post(
  'requestChatImageUpload',
  '/api/v1/chat-images/upload'
)
  .setHeaders(CommonHeaders)
  .setPayload(RequestChatImageUploadRequest)
  .addSuccess(RequestChatImageUploadResponse)
  .addError(SenderInboxDoesNotExistError, {status: 404})
  .addError(InvalidChallengeError, {status: 401})
  .annotate(MaxExpectedDailyCall, 2)

const InboxesApiGroup = HttpApiGroup.make('Inboxes')
  .add(UpdateInboxEndpoint)
  .add(CreateInboxEndpoint)
  .add(CheckInboxesExistEndpoint)
  .add(DeleteInboxEndpoint)
  .add(BlockInboxEndpoint)
  .add(RequestApprovalEndpoint)
  .add(RequestApprovalV2Endpoint)
  .add(CancelRequestApprovalEndpoint)
  .add(CancelRequestApprovalV2Endpoint)
  .add(ApproveRequestEndpoint)
  .add(DeleteInboxesEndpoint)
  .add(LeaveChatEndpoint)
  .add(DeletePulledMessagesEndpoint)

const MessagesApiGroup = HttpApiGroup.make('Messages')
  .add(RetrieveMessagesEndpoint)
  .add(SendMessageEndpoint)
  .add(SendMessagesEndpoint)

const ImagesApiGroup = HttpApiGroup.make('Images').add(
  RequestChatImageUploadEndpoint
)

export const ChatApiSpecification = HttpApi.make('Chat API')
  .add(InboxesApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(MessagesApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(ImagesApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .add(ChallengeApiGroup.middlewareEndpoints(RateLimitingMiddleware))
  .addError(NotFoundError, {status: 404})
  .addError(UnexpectedServerError, {status: 500})
