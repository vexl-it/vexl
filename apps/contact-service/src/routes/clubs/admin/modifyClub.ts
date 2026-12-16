import {HttpApiBuilder} from '@effect/platform/index'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {ContactInternalApiSpecification} from '@vexl-next/rest-api/src/services/contact/internalSpecification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect, pipe} from 'effect'
import {ClubsDbService} from '../../../db/ClubsDbService'

export const modifyClub = HttpApiBuilder.handler(
  ContactInternalApiSpecification,
  'ClubsAdmin',
  'modifyClub',
  (req) =>
    Effect.gen(function* () {
      const clubsDb = yield* ClubsDbService

      const existingClub = yield* pipe(
        clubsDb.findClubByUuid({uuid: req.payload.clubInfo.uuid}),
        Effect.flatten,
        Effect.catchTag('NoSuchElementException', (e) => new NotFoundError())
      )

      const modifiedClub = yield* clubsDb.updateClub({
        id: existingClub.id,
        data: {
          ...req.payload.clubInfo,
          madeInactiveAt: existingClub.madeInactiveAt,
          madeInactiveReason: existingClub.madeInactiveReason,
          report: existingClub.report,
        },
      })
      return {
        clubInfo: modifiedClub,
      }
    }).pipe(makeEndpointEffect)
)
