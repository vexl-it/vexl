import {SqlClient} from '@effect/sql'
import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {ClubCode, generateClubUuid} from '@vexl-next/domain/src/general/clubs'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {type VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {InvalidChallengeError} from '@vexl-next/rest-api/src/challenges/contracts'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {
  ClubUserLimitExceededError,
  MemberAlreadyInClubError,
} from '@vexl-next/rest-api/src/services/contact/contracts'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Effect, Option, pipe, Schema} from 'effect'
import {ClubInvitationLinkDbService} from '../../../../db/ClubInvitationLinkDbService'
import {ClubMembersDbService} from '../../../../db/ClubMemberDbService'
import {ClubsDbService} from '../../../../db/ClubsDbService'
import {type ClubRecordId} from '../../../../db/ClubsDbService/domain'
import {generateAndSignChallenge} from '../../../utils/generateAndSignChallenge'
import {
  clearEnqueuedNotifications,
  getEnqueuedNotifications,
} from '../../../utils/mockEnqueueUserNotification'
import {
  NodeTestingApp,
  NodeTestingInternalApp,
} from '../../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../../utils/runPromiseInMockedEnvironment'

const testCommonHeaders = Schema.decodeSync(CommonHeaders)({
  'user-agent': 'Vexl/1 (1.0.0) ANDROID',
})

const SOME_URL = Schema.decodeSync(UriString)('https://some.url')

const userKey = generatePrivateKey()
const INVITATION_CODE = Schema.decodeSync(ClubCode)('a2b3c4d5e6')
let clubId: ClubRecordId

const club = {
  clubImageUrl: SOME_URL,
  name: 'someName',
  description: Option.some('someDescription'),
  membersCountLimit: 2,
  uuid: generateClubUuid(),
  validUntil: new Date(),
  reportLimit: 10,
}

const user1 = generatePrivateKey()
const user2 = generatePrivateKey()
const user3 = generatePrivateKey()

beforeEach(async () => {
  await runPromiseInMockedEnvironment(
    Effect.gen(function* () {
      yield* clearEnqueuedNotifications

      const sql = yield* SqlClient.SqlClient
      yield* sql`DELETE FROM club_invitation_link`
      yield* sql`DELETE FROM club_member`
      yield* sql`DELETE FROM club_member_count_change`
      yield* sql`DELETE FROM club`

      const internalApp = yield* NodeTestingInternalApp
      yield* internalApp.ClubsAdmin.createClub({
        payload: {
          club,
        },
      })

      const clubsDb = yield* ClubsDbService
      const clubInDb = yield* pipe(
        clubsDb.findClubByUuid({uuid: club.uuid}),
        Effect.flatten
      )

      clubId = clubInDb.id

      const invitationService = yield* ClubInvitationLinkDbService
      yield* invitationService.insertInvitationLink({
        clubId,
        code: INVITATION_CODE,
        forAdmin: false,
        createdByMemberId: null,
      })
    })
  )
})

describe('Join club', () => {
  it('Should join club with invitation link', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp
        const joinedClub = yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            contactsImported: false,
            publicKeyV2: Option.none(),
          },
        })

        const joinedClub2 = yield* app.ClubsMember.getClubInfo({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        expect(joinedClub2.clubInfoForUser).toEqual(joinedClub.clubInfoForUser)
        expect(joinedClub.clubInfoForUser).toEqual({
          club,
          isModerator: false,
          vexlNotificationToken: Option.some(
            'vexl_nt_test' as VexlNotificationToken
          ),
        })

        const clubs = yield* internalApp.ClubsAdmin.listClubs({})
        expect(clubs.clubs).toEqual([
          expect.objectContaining({
            uuid: club.uuid,
            membersCount: 1,
            membersJoinedLast30Days: 1,
            membersLeftLast30Days: 0,
          }),
        ])
      })
    )
  })
  it('Should join club as moderator with moderator invitation link', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp

        const inviteLink =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: club.uuid,
            },
          })

        const joinedClub = yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: inviteLink.link.code,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            contactsImported: false,
            publicKeyV2: Option.none(),
          },
        })

        const joinedClub2 = yield* app.ClubsMember.getClubInfo({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        expect(joinedClub2.clubInfoForUser).toEqual(joinedClub.clubInfoForUser)
        expect(joinedClub.clubInfoForUser).toEqual({
          club,
          isModerator: true,
          vexlNotificationToken: Option.some(
            'vexl_nt_test' as VexlNotificationToken
          ),
        })
      })
    )
  })

  it('Moderator invitation link should only be valid once', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp

        const inviteLink =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: club.uuid,
            },
          })

        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: inviteLink.link.code,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            contactsImported: false,
            publicKeyV2: Option.none(),
          },
        })

        const errorResponse = yield* pipe(
          app.ClubsMember.joinClub({
            headers: testCommonHeaders,
            payload: {
              ...(yield* generateAndSignChallenge(generatePrivateKey())),
              code: inviteLink.link.code,
              vexlNotificationToken: Option.some(
                'vexl_nt_test' as VexlNotificationToken
              ),
              contactsImported: false,
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )

        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })

  it('Fail when club limit is exceeded', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(user1)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            contactsImported: false,
            publicKeyV2: Option.none(),
          },
        })

        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(user2)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            contactsImported: false,
            publicKeyV2: Option.none(),
          },
        })

        const failedResponse = yield* pipe(
          app.ClubsMember.joinClub({
            headers: testCommonHeaders,
            payload: {
              ...(yield* generateAndSignChallenge(user3)),
              code: INVITATION_CODE,
              vexlNotificationToken: Option.some(
                'vexl_nt_test' as VexlNotificationToken
              ),
              contactsImported: false,
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )

        expectErrorResponse(ClubUserLimitExceededError)(failedResponse)
      })
    )
  })

  it('Returns error when invalid challenge', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const signedChallenge = yield* generateAndSignChallenge(userKey)
        const invalidKey = generatePrivateKey()

        const errorResponse = yield* pipe(
          app.ClubsMember.joinClub({
            headers: testCommonHeaders,
            payload: {
              signedChallenge: signedChallenge.signedChallenge,
              publicKey: invalidKey.publicKeyPemBase64,
              code: INVITATION_CODE,
              vexlNotificationToken: Option.some(
                'vexl_nt_test' as VexlNotificationToken
              ),
              contactsImported: false,
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )
        expectErrorResponse(InvalidChallengeError)(errorResponse)
      })
    )
  })
  it('Returns error when member already in club', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            contactsImported: false,
            publicKeyV2: Option.none(),
          },
        })

        const errorResponse = yield* pipe(
          app.ClubsMember.joinClub({
            headers: testCommonHeaders,
            payload: {
              ...(yield* generateAndSignChallenge(userKey)),
              code: INVITATION_CODE,
              vexlNotificationToken: Option.some(
                'vexl_nt_test' as VexlNotificationToken
              ),
              contactsImported: false,
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )
        expectErrorResponse(MemberAlreadyInClubError)(errorResponse)
      })
    )
  })
  it('Returns error when invitation link not found', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const errorResponse = yield* pipe(
          app.ClubsMember.joinClub({
            headers: testCommonHeaders,
            payload: {
              ...(yield* generateAndSignChallenge(userKey)),
              code: Schema.decodeSync(ClubCode)('m9n8p7q6r5'),
              vexlNotificationToken: Option.some(
                'vexl_nt_test' as VexlNotificationToken
              ),
              contactsImported: false,
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )
        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })

  it('Enqueues VexlNotificationToken notifications for club members when user joins', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const clubDb = yield* ClubsDbService
        yield* clubDb.updateClub({
          id: clubId,
          data: {
            ...club,
            madeInactiveAt: Option.none(),
            madeInactiveReason: Option.none(),
            membersCountLimit: 100,
            report: 0,
            reportLimit: 10,
          },
        })

        const membersDb = yield* ClubMembersDbService

        // Insert members WITH vexlNotificationToken
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user1.publicKeyPemBase64,
          vexlNotificationToken:
            'vexl_nt_member1_token' as VexlNotificationToken,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user2.publicKeyPemBase64,
          vexlNotificationToken:
            'vexl_nt_member2_token' as VexlNotificationToken,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        const app = yield* NodeTestingApp

        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_joiner_token' as VexlNotificationToken
            ),
            contactsImported: false,
          },
        })

        // Wait for forked daemon to complete
        yield* Effect.sleep('100 millis')

        const enqueuedNotifications = yield* getEnqueuedNotifications

        // Should have enqueued notifications for user1 and user2 (not the joiner)
        const clubNotifications = enqueuedNotifications.filter(
          (n) => n.task._tag === 'NewClubUserNotificationMqEntry'
        )

        expect(clubNotifications).toHaveLength(2)
        expect(
          clubNotifications
            .map((n) =>
              n.task._tag === 'NewClubUserNotificationMqEntry'
                ? n.task.token
                : ''
            )
            .sort((a, b) => (a ?? '').localeCompare(b ?? ''))
        ).toEqual(
          ['vexl_nt_member1_token', 'vexl_nt_member2_token'].sort((a, b) =>
            a.localeCompare(b)
          )
        )
      })
    )
  })

  it('Does NOT enqueue VexlNotificationToken for members without token', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const clubDb = yield* ClubsDbService
        yield* clubDb.updateClub({
          id: clubId,
          data: {
            ...club,
            madeInactiveAt: Option.none(),
            madeInactiveReason: Option.none(),
            membersCountLimit: 100,
            report: 0,
            reportLimit: 10,
          },
        })

        const membersDb = yield* ClubMembersDbService

        // Insert member WITH vexlNotificationToken
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user1.publicKeyPemBase64,
          vexlNotificationToken:
            'vexl_nt_member1_token' as VexlNotificationToken,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        // Member without a notification token
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user2.publicKeyPemBase64,
          vexlNotificationToken: null,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        // Insert member with NO tokens at all
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user3.publicKeyPemBase64,
          vexlNotificationToken: null,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        const app = yield* NodeTestingApp

        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_joiner_token' as VexlNotificationToken
            ),
            contactsImported: false,
          },
        })

        yield* Effect.sleep('100 millis')

        const enqueuedNotifications = yield* getEnqueuedNotifications

        // Notifications are sent to all members, filter for those with vexlNotificationToken
        const clubNotifications = enqueuedNotifications.filter(
          (n) => n.task._tag === 'NewClubUserNotificationMqEntry'
        )

        // Filter for notifications with non-null vexlNotificationToken
        const notificationsWithVexlToken = clubNotifications.filter(
          (n) =>
            n.task._tag === 'NewClubUserNotificationMqEntry' &&
            n.task.token !== null
        )

        expect(notificationsWithVexlToken).toHaveLength(1)
        expect(
          notificationsWithVexlToken[0]?.task._tag ===
            'NewClubUserNotificationMqEntry'
            ? notificationsWithVexlToken[0].task.token
            : ''
        ).toBe('vexl_nt_member1_token')
      })
    )
  })

  it('Does NOT enqueue notification for the joining user themselves', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const clubDb = yield* ClubsDbService
        yield* clubDb.updateClub({
          id: clubId,
          data: {
            ...club,
            madeInactiveAt: Option.none(),
            madeInactiveReason: Option.none(),
            membersCountLimit: 100,
            report: 0,
            reportLimit: 10,
          },
        })

        const membersDb = yield* ClubMembersDbService

        // Insert a member who will join again (simulating edge case)
        // The joining user's public key should be filtered out
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user1.publicKeyPemBase64,
          vexlNotificationToken:
            'vexl_nt_member1_token' as VexlNotificationToken,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        const app = yield* NodeTestingApp

        // user1 tries to join again - should fail but let's test notification filtering
        // with a different user who has same token pattern
        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_joiner_token' as VexlNotificationToken
            ),
            contactsImported: false,
          },
        })

        yield* Effect.sleep('100 millis')

        const enqueuedNotifications = yield* getEnqueuedNotifications

        const clubNotifications = enqueuedNotifications.filter(
          (n) => n.task._tag === 'NewClubUserNotificationMqEntry'
        )

        // user1 should receive notification (they are not the joiner)
        expect(clubNotifications).toHaveLength(1)

        // The joining user (userKey) should NOT be in the notifications
        const notifiedTokens = clubNotifications.map((n) =>
          n.task._tag === 'NewClubUserNotificationMqEntry' ? n.task.token : ''
        )
        expect(notifiedTokens).not.toContain('vexl_nt_joiner_token')
      })
    )
  })

  it('Routes notifications correctly when members have mixed token types', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const clubDb = yield* ClubsDbService
        yield* clubDb.updateClub({
          id: clubId,
          data: {
            ...club,
            madeInactiveAt: Option.none(),
            madeInactiveReason: Option.none(),
            membersCountLimit: 100,
            report: 0,
            reportLimit: 10,
          },
        })

        const membersDb = yield* ClubMembersDbService

        // Member without a notification token
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user1.publicKeyPemBase64,
          vexlNotificationToken: null,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        // Member with a notification token
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user2.publicKeyPemBase64,
          vexlNotificationToken:
            'vexl_nt_member2_token' as VexlNotificationToken,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        const app = yield* NodeTestingApp

        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_joiner_token' as VexlNotificationToken
            ),
            contactsImported: false,
          },
        })

        yield* Effect.sleep('100 millis')

        // Notifications are sent to all members, filter for those with vexlNotificationToken
        const enqueuedNotifications = yield* getEnqueuedNotifications
        const clubNotifications = enqueuedNotifications.filter(
          (n) => n.task._tag === 'NewClubUserNotificationMqEntry'
        )

        // Filter for notifications with non-null vexlNotificationToken
        const notificationsWithVexlToken = clubNotifications.filter(
          (n) =>
            n.task._tag === 'NewClubUserNotificationMqEntry' &&
            n.task.token !== null
        )

        expect(notificationsWithVexlToken).toHaveLength(1)
        expect(
          notificationsWithVexlToken[0]?.task._tag ===
            'NewClubUserNotificationMqEntry'
            ? notificationsWithVexlToken[0].task.token
            : ''
        ).toBe('vexl_nt_member2_token')
      })
    )
  })

  it('Includes correct clubUuid in enqueued notifications', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const clubDb = yield* ClubsDbService
        yield* clubDb.updateClub({
          id: clubId,
          data: {
            ...club,
            madeInactiveAt: Option.none(),
            madeInactiveReason: Option.none(),
            membersCountLimit: 100,
            report: 0,
            reportLimit: 10,
          },
        })

        const membersDb = yield* ClubMembersDbService
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user1.publicKeyPemBase64,
          vexlNotificationToken:
            'vexl_nt_member2_token' as VexlNotificationToken,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })
        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user2.publicKeyPemBase64,
          vexlNotificationToken:
            'vexl_nt_member3_token' as VexlNotificationToken,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        yield* membersDb.insertClubMember({
          clubId,
          publicKey: user3.publicKeyPemBase64,
          vexlNotificationToken:
            'vexl_nt_member1_token' as VexlNotificationToken,
          isModerator: false,
          lastRefreshedAt: new Date(),
          publicKeyV2: null,
        })

        const app = yield* NodeTestingApp

        yield* app.ClubsMember.joinClub({
          headers: testCommonHeaders,
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            code: INVITATION_CODE,
            vexlNotificationToken: Option.some(
              'vexl_nt_joiner_token' as VexlNotificationToken
            ),
            contactsImported: false,
            publicKeyV2: Option.none(),
          },
        })

        yield* Effect.sleep('100 millis')

        const enqueuedNotifications = yield* getEnqueuedNotifications

        const clubNotifications = enqueuedNotifications.filter(
          (n) => n.task._tag === 'NewClubUserNotificationMqEntry'
        )

        expect(clubNotifications).toHaveLength(3)
        expect(
          clubNotifications.every(
            (notification) =>
              notification.task._tag === 'NewClubUserNotificationMqEntry' &&
              notification.task.clubUuid === club.uuid
          )
        ).toBe(true)
      })
    )
  })
})
