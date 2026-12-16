import {HttpApiBuilder} from '@effect/platform/index'
import {ClubAlreadyExistsError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {ContactInternalApiSpecification} from '@vexl-next/rest-api/src/services/contact/internalSpecification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect, Option} from 'effect'
import {ClubsDbService} from '../../../db/ClubsDbService'

export const createClub = HttpApiBuilder.handler(
  ContactInternalApiSpecification,
  'ClubsAdmin',
  'createClub',
  (req) =>
    Effect.gen(function* () {
      const clubsDb = yield* ClubsDbService

      const existingClub = yield* clubsDb.findClubByUuid({
        uuid: req.payload.club.uuid,
      })
      if (Option.isSome(existingClub)) {
        return yield* new ClubAlreadyExistsError()
      }

      const createdClub = yield* clubsDb.insertClub({
        ...req.payload.club,
        madeInactiveAt: Option.none(),
        madeInactiveReason: Option.none(),
        report: 0,
      })
      return {
        clubInfo: createdClub,
      }
    }).pipe(makeEndpointEffect)
)
