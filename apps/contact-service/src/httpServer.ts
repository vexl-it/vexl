import {
  HttpApiBuilder,
  HttpApiSwagger,
  HttpMiddleware,
  HttpServer,
} from '@effect/platform/index'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {DashboardReportsService} from '@vexl-next/server-utils/src/DashboardReportsService'
import {healthServerLayer} from '@vexl-next/server-utils/src/HealthServer'
import {NodeHttpServerLiveWithPortFromEnv} from '@vexl-next/server-utils/src/NodeHttpServerLiveWithPortFromEnv'
import {RateLimitingService} from '@vexl-next/server-utils/src/RateLimiting'
import {rateLimitingMiddlewareLayer} from '@vexl-next/server-utils/src/RateLimiting/rateLimitngMiddlewareLayer'
import {RedisConnectionService} from '@vexl-next/server-utils/src/RedisConnection'

import {RedisService} from '@vexl-next/server-utils/src/RedisService'
import {ServerCrypto} from '@vexl-next/server-utils/src/ServerCrypto'
import {MetricsClientService} from '@vexl-next/server-utils/src/metrics/MetricsClientService'
import {serverSecurityMiddlewareLayer} from '@vexl-next/server-utils/src/serverSecurity'
import {createChallenge} from '@vexl-next/server-utils/src/services/challenge/routes/createChalenge'
import {createChallenges} from '@vexl-next/server-utils/src/services/challenge/routes/createChallenges'
import {Layer} from 'effect'
import {CleanReportedClubRecordsWorkerLayer} from './cleanReportedClubRecordsWorker'
import {cryptoConfig, healthServerPortConfig, redisUrl} from './configs'
import {BannedNumberDbService} from './db/BannedNumberDbService'
import {ClubInvitationLinkDbService} from './db/ClubInvitationLinkDbService'
import {ClubMemberCountChangeDbService} from './db/ClubMemberCountChangeDbService'
import {ClubMembersDbService} from './db/ClubMemberDbService'
import {ClubsDbService} from './db/ClubsDbService'
import {ContactDbService} from './db/ContactDbService'
import {UserDbService} from './db/UserDbService'
import DbLayer from './db/layer'
import {internalServerLive} from './internalServer'

import {S3Service} from '@vexl-next/server-utils/src/S3Service'
import {getClubContacts} from './routes/clubs/member/getClubContacts'
import {getClubInfo} from './routes/clubs/member/getClubInfo'
import {getClubInfoByAccessCode} from './routes/clubs/member/getClubInfoByAccessCode'
import {joinClub} from './routes/clubs/member/joinClub'
import {leaveClub} from './routes/clubs/member/leaveClub'
import {reportClub} from './routes/clubs/member/reportClub'
import {setPublicKeyV2} from './routes/clubs/member/setPublicKeyV2'
import {addUserToTheClub} from './routes/clubs/moderator/addUserToTheClub'
import {deactivateClubJoinLink} from './routes/clubs/moderator/deactivateClubJoinLink'
import {generateClubJoinLink} from './routes/clubs/moderator/generateClubJoinLink'
import {listClubLinks} from './routes/clubs/moderator/listClubLinks'
import {convertPhoneNumberHashesToServerHashes} from './routes/contacts/convertPhoneNumberHashesToServerHashes'
import {fetchCommonConnectionsPaginated} from './routes/contacts/fetchCommonConnectionsPaginated'
import {fetchMyContactsPaginated} from './routes/contacts/fetchMyContactsPaginated'
import {importContacts} from './routes/contacts/importContacts'
import {ImportContactsQuotaService} from './routes/contacts/importContactsQuotaService'
import {addExtraPhoneNumber} from './routes/user/addExtraPhoneNumber'
import {checkExtraPhoneNumberExists} from './routes/user/checkExtraPhoneNumberExists'
import {checkExtraPhoneNumbers} from './routes/user/checkExtraPhoneNumbers'
import {checkUserExists} from './routes/user/checkUserExists'
import {createUser} from './routes/user/createUser'
import {deleteUser} from './routes/user/deleteUser'
import {eraseUserFromNetwork} from './routes/user/eraseUserFromNetwork'
import {refreshUser} from './routes/user/refreshUser'
import {removeExtraPhoneNumber} from './routes/user/removeExtraPhoneNumber'
import {restoreUser} from './routes/user/restoreUser'
import {updateNotificationToken} from './routes/user/updateNotificationToken'
import {ScheduledTaskWorkersLayer} from './scheduledTaskWorkers'
import {UserNotificationService} from './services/UserNotificationService'

const UserApiGroupLive = HttpApiBuilder.group(
  ContactApiSpecification,
  'User',
  (h) =>
    h
      .handle('checkUserExists', checkUserExists)
      .handle('createUser', createUser)
      .handle('refreshUser', refreshUser)
      .handle('restoreUser', restoreUser)
      .handle('deleteUser', deleteUser)
      .handle('addExtraPhoneNumber', addExtraPhoneNumber)
      .handle('removeExtraPhoneNumber', removeExtraPhoneNumber)
      .handle('checkExtraPhoneNumbers', checkExtraPhoneNumbers)
      .handle('checkExtraPhoneNumberExists', checkExtraPhoneNumberExists)
      .handle('eraseUserFromNetwork', eraseUserFromNetwork)
      .handle('updateNotificationToken', updateNotificationToken)
)

const ContactApiGroupLive = HttpApiBuilder.group(
  ContactApiSpecification,
  'Contact',
  (h) =>
    h
      .handle('importContacts', importContacts)
      .handle('fetchMyContactsPaginated', fetchMyContactsPaginated)
      .handle(
        'fetchCommonConnectionsPaginated',
        fetchCommonConnectionsPaginated
      )
      .handle(
        'convertPhoneNumberHashesToServerHashes',
        convertPhoneNumberHashesToServerHashes
      )
)

const ClubsMemberApiGroupLive = HttpApiBuilder.group(
  ContactApiSpecification,
  'ClubsMember',
  (h) =>
    h
      .handle('getClubInfo', getClubInfo)
      .handle('joinClub', joinClub)
      .handle('leaveClub', leaveClub)
      .handle('getClubContacts', getClubContacts)
      .handle('getClubInfoByAccessCode', getClubInfoByAccessCode)
      .handle('reportClub', reportClub)
      .handle('setPublicKeyV2', setPublicKeyV2)
)

const ClubsModeratorApiGroupLive = HttpApiBuilder.group(
  ContactApiSpecification,
  'ClubsModerator',
  (h) =>
    h
      .handle('generateClubJoinLink', generateClubJoinLink)
      .handle('deactivateClubJoinLink', deactivateClubJoinLink)
      .handle('addUserToTheClub', addUserToTheClub)
      .handle('listClubLinks', listClubLinks)
)

const ChallengeApiGroupLive = HttpApiBuilder.group(
  ContactApiSpecification,
  'Challenges',
  (h) =>
    h
      .handle('createChallenge', createChallenge)
      .handle('createChallengeBatch', createChallenges)
)

export const ContactApiLive = HttpApiBuilder.api(ContactApiSpecification).pipe(
  Layer.provide(UserApiGroupLive),
  Layer.provide(ContactApiGroupLive),
  Layer.provide(ClubsMemberApiGroupLive),
  Layer.provide(ClubsModeratorApiGroupLive),
  Layer.provide(ChallengeApiGroupLive),
  Layer.provide(rateLimitingMiddlewareLayer(ContactApiSpecification)),
  Layer.provide(serverSecurityMiddlewareLayer(ContactApiSpecification))
)

export const ApiServerLive = HttpApiBuilder.serve(HttpMiddleware.logger).pipe(
  Layer.provide(HttpApiSwagger.layer()),
  Layer.provide(ContactApiLive),
  HttpServer.withLogAddress,
  Layer.provide(NodeHttpServerLiveWithPortFromEnv)
)

const DbsLive = Layer.mergeAll(
  ContactDbService.Live,
  UserDbService.Live,
  ClubsDbService.Live,
  ClubMembersDbService.Live,
  ClubMemberCountChangeDbService.Live,
  ClubInvitationLinkDbService.Live,
  BannedNumberDbService.Live
).pipe(Layer.provideMerge(DbLayer))

export const HttpServerLive = Layer.mergeAll(
  ApiServerLive,
  internalServerLive,
  CleanReportedClubRecordsWorkerLayer,
  ScheduledTaskWorkersLayer,
  healthServerLayer({port: healthServerPortConfig})
).pipe(
  Layer.provide(RateLimitingService.Live),
  Layer.provide(UserNotificationService.Live),
  Layer.provide(ImportContactsQuotaService.Live),
  Layer.provide(DbsLive),
  Layer.provide(RedisService.Live),
  Layer.provide(S3Service.Live),
  Layer.provide(MetricsClientService.Live),
  Layer.provide(RedisConnectionService.layer(redisUrl)),
  Layer.provide(ServerCrypto.layer(cryptoConfig)),
  Layer.provide(DashboardReportsService.Live)
)
