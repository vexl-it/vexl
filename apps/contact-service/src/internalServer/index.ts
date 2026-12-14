import {HttpApiBuilder} from '@effect/platform/index'
import {UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {ContactInternalApiSpecification} from '@vexl-next/rest-api/src/services/contact/internalSpecification'
import {AdminTokenMiddlewareLive} from '@vexl-next/server-utils/src/adminTokenMiddleware'
import {internalServerPortConfig} from '@vexl-next/server-utils/src/commonConfigs'
import {makeInternalApiServer} from '@vexl-next/server-utils/src/InternalServer'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect, Layer, pipe} from 'effect'
import {addBannedNumbers} from '../routes/bannedNumbers/addBannedNumbers'
import {deleteBannedNumber} from '../routes/bannedNumbers/deleteBannedNumber'
import {listBannedNumbers} from '../routes/bannedNumbers/listBannedNumbers'
import {createClub} from '../routes/clubs/admin/createClub'
import {generateClubInviteLink} from '../routes/clubs/admin/generateClubInviteLink'
import {getClubStats} from '../routes/clubs/admin/getClubStats'
import {listClubs} from '../routes/clubs/admin/listClubs'
import {modifyClub} from '../routes/clubs/admin/modifyClub'
import {reactivateClub} from '../routes/clubs/admin/reactivateClub'
import {requestClubImageUpload} from '../routes/clubs/admin/requestClubImageUpload'
import {testHasingSpeed} from './routes/testHashingSpeed'

const ClubsAdminApiGroupLive = HttpApiBuilder.group(
  ContactInternalApiSpecification,
  'ClubsAdmin',
  (h) =>
    h
      .handle('createClub', createClub)
      .handle('modifyClub', modifyClub)
      .handle('generateClubInviteLinkForAdmin', generateClubInviteLink)
      .handle('listClubs', listClubs)
      .handle('getClubStats', getClubStats)
      .handle('reactivateClub', reactivateClub)
      .handle('requestClubImageUpload', requestClubImageUpload)
)

const BannedNumbersAdminApiGroupLive = HttpApiBuilder.group(
  ContactInternalApiSpecification,
  'BannedNumbersAdmin',
  (h) =>
    h
      .handle('listBannedNumbers', listBannedNumbers)
      .handle('addBannedNumbers', addBannedNumbers)
      .handle('deleteBannedNumber', deleteBannedNumber)
)

const DebugApiGroupLive = HttpApiBuilder.group(
  ContactInternalApiSpecification,
  'Debug',
  (h) =>
    h.handle('testHashingSpeed', (req) =>
      Effect.gen(function* () {
        const durationMs = yield* pipe(
          testHasingSpeed(req.payload.iterations, req.payload.numberOfElements),
          Effect.mapError(
            (cause) => new UnexpectedServerError({status: 500, cause})
          )
        )
        return {durationMs}
      }).pipe(makeEndpointEffect)
    )
)

export const ContactInternalApiLive = HttpApiBuilder.api(
  ContactInternalApiSpecification
).pipe(
  Layer.provide(ClubsAdminApiGroupLive),
  Layer.provide(BannedNumbersAdminApiGroupLive),
  Layer.provide(DebugApiGroupLive),
  Layer.provide(AdminTokenMiddlewareLive)
)

export const internalServerLive = makeInternalApiServer(
  ContactInternalApiLive,
  {port: internalServerPortConfig}
)
