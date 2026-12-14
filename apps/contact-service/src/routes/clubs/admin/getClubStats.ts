import {HttpApiBuilder} from '@effect/platform/index'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {ContactInternalApiSpecification} from '@vexl-next/rest-api/src/services/contact/internalSpecification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Array, Effect, pipe} from 'effect'
import {ClubMemberCountChangeDbService} from '../../../db/ClubMemberCountChangeDbService'
import {ClubsDbService} from '../../../db/ClubsDbService'

export const getClubStats = HttpApiBuilder.handler(
  ContactInternalApiSpecification,
  'ClubsAdmin',
  'getClubStats',
  (req) =>
    Effect.gen(function* () {
      const clubsDb = yield* ClubsDbService
      const memberCountChangesDb = yield* ClubMemberCountChangeDbService
      const club = yield* pipe(
        clubsDb.findClubAdminByUuid({uuid: req.urlParams.clubUuid}),
        Effect.flatten,
        Effect.catchTag('NoSuchElementException', () => new NotFoundError())
      )
      const changes = yield* memberCountChangesDb.listForClub({clubId: club.id})

      return {
        membersCount: club.membersCount,
        changes: pipe(
          changes,
          Array.map(({day, joinedCount, leftCount}) => ({
            day,
            joinedCount,
            leftCount,
          }))
        ),
      }
    }).pipe(makeEndpointEffect)
)
