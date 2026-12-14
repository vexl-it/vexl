import {HttpApiBuilder} from '@effect/platform/index'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {type GenerateInviteLinkForAdminResponse} from '@vexl-next/rest-api/src/services/contact/contracts'
import {ContactInternalApiSpecification} from '@vexl-next/rest-api/src/services/contact/internalSpecification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {Effect, pipe} from 'effect'
import {ClubInvitationLinkDbService} from '../../../db/ClubInvitationLinkDbService'
import {ClubsDbService} from '../../../db/ClubsDbService'
import {createFullLink} from '../utils/createFullLink'
import {generateRandomInviteCode} from '../utils/generateRandomInviteCode'

export const generateClubInviteLink = HttpApiBuilder.handler(
  ContactInternalApiSpecification,
  'ClubsAdmin',
  'generateClubInviteLinkForAdmin',
  (req) =>
    Effect.gen(function* () {
      const clubsDb = yield* ClubsDbService
      const invitationDb = yield* ClubInvitationLinkDbService

      const club = yield* pipe(
        clubsDb.findClubByUuid({uuid: req.payload.clubUuid}),
        Effect.flatten,
        Effect.catchTag('NoSuchElementException', (e) => new NotFoundError())
      )

      const generatedLink = yield* pipe(
        generateRandomInviteCode,
        Effect.flatMap((code) =>
          invitationDb.insertInvitationLink({
            clubId: club.id,
            createdByMemberId: null,
            forAdmin: true,
            code,
          })
        ),
        Effect.tapError((e) =>
          Effect.log(
            'Error in insertInvitationLink. Code is probably not unique. Retrying...',
            e
          )
        ),
        Effect.retry({times: 3}) // retry if code is not unique
      )

      return {
        clubUuid: club.uuid,
        link: {
          code: generatedLink.code,
          fullLink: yield* createFullLink(generatedLink.code),
        },
      } satisfies GenerateInviteLinkForAdminResponse
    }).pipe(makeEndpointEffect)
)
