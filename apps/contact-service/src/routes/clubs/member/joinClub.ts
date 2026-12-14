import {HttpApiBuilder} from '@effect/platform/index'
import {
  NotFoundError,
  UnexpectedServerError,
} from '@vexl-next/domain/src/general/commonErrors'
import {MemberAlreadyInClubError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {ContactApiSpecification} from '@vexl-next/rest-api/src/services/contact/specification'
import {makeEndpointEffect} from '@vexl-next/server-utils/src/makeEndpointEffect'
import {commonMetricAttributesFromHeaders} from '@vexl-next/server-utils/src/metrics/commonMetricAttributesFromHeaders'
import {validateChallengeInBody} from '@vexl-next/server-utils/src/services/challenge/utils/validateChallengeInBody'
import {Effect, Option} from 'effect'
import {ClubInvitationLinkDbService} from '../../../db/ClubInvitationLinkDbService'
import {ClubMemberCountChangeDbService} from '../../../db/ClubMemberCountChangeDbService'
import {ClubMembersDbService} from '../../../db/ClubMemberDbService'
import {ClubsDbService} from '../../../db/ClubsDbService'
import {reportUserJoinedClubAndImportedContacts} from '../../../metrics'
import {UserNotificationService} from '../../../services/UserNotificationService'
import {findClubMemberByPublicKeyV1OrV2} from '../../../utils/findClubMemberByPublicKeyV1OrV2'
import {withClubJoiningActionLock} from '../../../utils/withClubJoiningActionLock'
import {clubHasCapacityForAnotherUser} from '../utils/clubHasCapacityForAnotherUser'

export const joinClub = HttpApiBuilder.handler(
  ContactApiSpecification,
  'ClubsMember',
  'joinClub',
  (req) =>
    Effect.gen(function* (_) {
      yield* _(validateChallengeInBody(req.payload))

      const clubsDb = yield* _(ClubsDbService)
      const membersDb = yield* _(ClubMembersDbService)
      const memberCountChangesDb = yield* _(ClubMemberCountChangeDbService)
      const linksDb = yield* _(ClubInvitationLinkDbService)
      const userNotificationService = yield* _(UserNotificationService)

      const findInvite = linksDb
        .findInvitationLinkByCode({
          code: req.payload.code,
        })
        .pipe(
          Effect.flatten,
          Effect.catchTag(
            'NoSuchElementException',
            () =>
              new NotFoundError({
                message: 'Invitation link not found error',
              })
          )
        )

      const originalInvite = yield* findInvite
      const findClub = clubsDb
        .findClub({
          id: originalInvite.clubId,
        })
        .pipe(
          Effect.flatten,
          Effect.catchTag(
            'NoSuchElementException',
            () =>
              new UnexpectedServerError({
                status: 500,
                cause: new Error(
                  'Club not found by id from invitation link. This should not happen'
                ),
              })
          )
        )

      const {uuid} = yield* findClub

      return yield* _(
        Effect.gen(function* (_) {
          // A previous holder may have consumed this admin link while we waited.
          const inviteLink = yield* findInvite.pipe(
            Effect.filterOrFail(
              (link) => link.id === originalInvite.id,
              () => new NotFoundError({message: 'Invitation link not found'})
            )
          )
          const club = yield* findClub
          yield* _(clubHasCapacityForAnotherUser(club))
          yield* _(
            findClubMemberByPublicKeyV1OrV2(
              Option.getOrElse(
                req.payload.publicKeyV2,
                () => req.payload.publicKey
              )
            ),
            Effect.option,
            Effect.filterOrFail(
              Option.isNone,
              () => new MemberAlreadyInClubError()
            )
          )

          const member = yield* _(
            membersDb.insertClubMember({
              clubId: club.id,
              publicKey: req.payload.publicKey,
              publicKeyV2: Option.getOrNull(req.payload.publicKeyV2),
              isModerator: inviteLink.forAdmin,
              lastRefreshedAt: new Date(),
              vexlNotificationToken: Option.getOrNull(
                req.payload.vexlNotificationToken
              ),
            })
          )

          yield* _(
            memberCountChangesDb.incrementJoined({clubId: club.id, count: 1})
          )

          if (inviteLink.forAdmin) {
            yield* _(Effect.log('Deleting used invitation link'))
            yield* _(
              linksDb.deleteInvitationLink({
                id: inviteLink.id,
              })
            )
          }

          yield* _(
            userNotificationService.notifyOthersAboutNewClubUser(
              club.uuid,
              Option.getOrElse(
                req.payload.publicKeyV2,
                () => req.payload.publicKey
              )
            )
          )

          yield* _(
            reportUserJoinedClubAndImportedContacts({
              clubUUid: club.uuid,
              contactsImported: req.payload.contactsImported,
              value: 1,
              commonMetricAttributes: commonMetricAttributesFromHeaders(
                req.headers
              ),
            })
          )

          return {
            clubInfoForUser: {
              club,
              isModerator: member.isModerator,
              vexlNotificationToken: Option.fromNullable(
                member.vexlNotificationToken
              ),
            },
          }
        }),
        withClubJoiningActionLock(uuid)
      )
    }).pipe(makeEndpointEffect)
)
