import {SqlClient} from '@effect/sql'
import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {ClubCode, generateClubUuid} from '@vexl-next/domain/src/general/clubs'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {Array, Effect, Option, pipe, Schema} from 'effect'
import {ClubInvitationLinkDbService} from '../../../db/ClubInvitationLinkDbService'
import {ClubMembersDbService} from '../../../db/ClubMemberDbService'
import {ClubsDbService} from '../../../db/ClubsDbService'
import {checkForInactiveUsers} from '../../../internalServer/routes/checkForInactiveUsers'
import {NodeTestingInternalApp} from '../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../utils/runPromiseInMockedEnvironment'

const SOME_URL = Schema.decodeSync(UriString)('https://some.url')

describe('Check for inactive club members', () => {
  beforeEach(async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        yield* sql`DELETE FROM club_invitation_link`
        yield* sql`DELETE FROM club_member`
        yield* sql`DELETE FROM club_member_count_change`
        yield* sql`DELETE FROM club`
      })
    )
  })

  it('counts removed inactive members as left for each club', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const firstClubUuid = generateClubUuid()
        const secondClubUuid = generateClubUuid()
        const validUntil = new Date(Date.now() + 24 * 60 * 60 * 1000)

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              uuid: firstClubUuid,
              name: 'Alpha',
              description: Option.none(),
              membersCountLimit: 100,
              clubImageUrl: SOME_URL,
              validUntil,
              reportLimit: 10,
            },
          },
        })
        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              uuid: secondClubUuid,
              name: 'Beta',
              description: Option.none(),
              membersCountLimit: 100,
              clubImageUrl: SOME_URL,
              validUntil,
              reportLimit: 10,
            },
          },
        })

        const clubsDb = yield* ClubsDbService
        const firstClub = yield* pipe(
          clubsDb.findClubByUuid({uuid: firstClubUuid}),
          Effect.flatten
        )
        const secondClub = yield* pipe(
          clubsDb.findClubByUuid({uuid: secondClubUuid}),
          Effect.flatten
        )
        const membersDb = yield* ClubMembersDbService
        const inactiveAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000)
        const activeAt = new Date(Date.now() - 24 * 60 * 60 * 1000)

        yield* pipe(
          [
            {clubId: firstClub.id, lastRefreshedAt: inactiveAt},
            {clubId: firstClub.id, lastRefreshedAt: inactiveAt},
            {clubId: firstClub.id, lastRefreshedAt: activeAt},
            {clubId: secondClub.id, lastRefreshedAt: inactiveAt},
          ],
          Array.map(({clubId, lastRefreshedAt}) => {
            const key = generatePrivateKey()
            return membersDb.insertClubMember({
              clubId,
              publicKey: key.publicKeyPemBase64,
              publicKeyV2: null,
              vexlNotificationToken: null,
              lastRefreshedAt,
              isModerator: false,
            })
          }),
          Effect.all
        )

        yield* checkForInactiveUsers

        const result = yield* internalApp.ClubsAdmin.listClubs({})
        expect(result.clubs).toEqual([
          expect.objectContaining({
            uuid: firstClubUuid,
            membersCount: 1,
            membersLeftLast30Days: 2,
          }),
          expect.objectContaining({
            uuid: secondClubUuid,
            membersCount: 0,
            membersLeftLast30Days: 1,
          }),
        ])
      })
    )
  })

  it('removes inactive members together with invitation links they created', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const clubUuid = generateClubUuid()

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              uuid: clubUuid,
              name: 'Alpha',
              description: Option.none(),
              membersCountLimit: 100,
              clubImageUrl: SOME_URL,
              validUntil: new Date(Date.now() + 24 * 60 * 60 * 1000),
              reportLimit: 10,
            },
          },
        })

        const clubsDb = yield* ClubsDbService
        const club = yield* pipe(
          clubsDb.findClubByUuid({uuid: clubUuid}),
          Effect.flatten
        )
        const membersDb = yield* ClubMembersDbService
        const linksDb = yield* ClubInvitationLinkDbService

        const [inactiveModerator, activeModerator] = yield* pipe(
          [new Date(Date.now() - 31 * 24 * 60 * 60 * 1000), new Date()],
          Array.map((lastRefreshedAt) =>
            membersDb.insertClubMember({
              clubId: club.id,
              publicKey: generatePrivateKey().publicKeyPemBase64,
              publicKeyV2: null,
              vexlNotificationToken: null,
              lastRefreshedAt,
              isModerator: true,
            })
          ),
          Effect.all
        )
        yield* pipe(
          [
            {member: inactiveModerator, code: 'a2b3c4d5e6'},
            {member: activeModerator, code: 'p7q8r9t2u3'},
          ],
          Array.map(({member, code}) =>
            linksDb.insertInvitationLink({
              clubId: club.id,
              createdByMemberId: member.id,
              forAdmin: false,
              code: Schema.decodeSync(ClubCode)(code),
            })
          ),
          Effect.all
        )

        yield* checkForInactiveUsers

        const remainingMembers = yield* membersDb.queryAllClubMembers({
          id: club.id,
        })
        expect(remainingMembers).toEqual([
          expect.objectContaining({id: activeModerator.id}),
        ])
        const remainingLinks = yield* linksDb.findInvitationLinkByClubId({
          clubId: club.id,
        })
        expect(remainingLinks).toEqual([
          expect.objectContaining({createdByMemberId: activeModerator.id}),
        ])
      })
    )
  })
})
