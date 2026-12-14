import {SqlClient} from '@effect/sql'
import {type PublicKeyV2} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {generateClubUuid} from '@vexl-next/domain/src/general/clubs'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {type VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {generateV2KeyPair} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {InvalidChallengeError} from '@vexl-next/rest-api/src/challenges/contracts'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Effect, Option, pipe, Schema} from 'effect'
import {ClubMembersDbService} from '../../../../db/ClubMemberDbService'
import {ClubsDbService} from '../../../../db/ClubsDbService'
import {
  createMockedUser,
  type MockedUser,
} from '../../../utils/createMockedUser'
import {generateAndSignChallenge} from '../../../utils/generateAndSignChallenge'
import {
  NodeTestingApp,
  NodeTestingInternalApp,
} from '../../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../../utils/runPromiseInMockedEnvironment'
import {withEnvVar} from '../../contacts/utils'

const CLUB_VALID_UNTIL = new Date(Date.now() + 1000 * 60 * 60)
const SOME_URL = Schema.decodeSync(UriString)('https://some.url')
let user1: MockedUser
let user2: MockedUser
const commonHeaders = Schema.decodeSync(CommonHeaders)({
  'user-agent': 'Vexl/1 (1.0.0) ANDROID',
})

describe('Get club contacts', () => {
  beforeEach(async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient

        user1 = yield* createMockedUser('+420733333331')
        user2 = yield* createMockedUser('+420733333332')

        yield* sql`DELETE FROM club_invitation_link`
        yield* sql`DELETE FROM club_member`
        yield* sql`DELETE FROM club`
      })
    )
  })

  it('Should return club members for users that are in the same club', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp
        const forClubUuid = generateClubUuid()

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              clubImageUrl: SOME_URL,
              name: 'someName',
              description: Option.some('someDescription'),
              membersCountLimit: 100,
              uuid: forClubUuid,
              validUntil: CLUB_VALID_UNTIL,
              reportLimit: 10,
            },
          },
        })

        const challengeForUser1 = yield* generateAndSignChallenge(
          user1.mainKeyPair
        )

        const challengeForUser2 = yield* generateAndSignChallenge(
          user2.mainKeyPair
        )

        const inviteLink1 =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClubUuid,
            },
          })

        // user1 joins the club
        yield* app.ClubsMember.joinClub({
          headers: commonHeaders,
          payload: {
            code: inviteLink1.link.code,
            contactsImported: false,
            signedChallenge: challengeForUser1.signedChallenge,
            publicKey: challengeForUser1.publicKey,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        const inviteLink2 =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClubUuid,
            },
          })

        // user2 joins the club
        yield* app.ClubsMember.joinClub({
          headers: commonHeaders,
          payload: {
            code: inviteLink2.link.code,
            contactsImported: false,
            signedChallenge: challengeForUser2.signedChallenge,
            publicKey: challengeForUser2.publicKey,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        const secondChallengeForUser1 = yield* generateAndSignChallenge(
          user1.mainKeyPair
        )

        const clubMembers = yield* app.ClubsMember.getClubContacts({
          headers: commonHeaders,
          payload: {
            clubUuid: forClubUuid,
            publicKey: secondChallengeForUser1.publicKey,
            publicKeyV2: secondChallengeForUser1.publicKeyV2,
            signedChallenge: secondChallengeForUser1.signedChallenge,
          },
        })

        expect(clubMembers.items).toHaveLength(2)
        expect(clubMembers.clubUuid).toEqual(forClubUuid)
        // Response items are compatible keys (v1 and v2).
        expect(clubMembers.items).toContain(
          user1.mainKeyPair.publicKeyPemBase64
        )
        expect(clubMembers.items).toContain(
          user2.mainKeyPair.publicKeyPemBase64
        )
      })
    )
  })

  it('Should return error for invalid challenge', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp
        const forClubUuid = generateClubUuid()

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              clubImageUrl: SOME_URL,
              name: 'someName',
              description: Option.some('someDescription'),
              membersCountLimit: 100,
              uuid: forClubUuid,
              validUntil: CLUB_VALID_UNTIL,
              reportLimit: 10,
            },
          },
        })

        const challengeForUser = yield* generateAndSignChallenge(
          user1.mainKeyPair
        )

        const inviteLink =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClubUuid,
            },
          })

        yield* app.ClubsMember.joinClub({
          headers: commonHeaders,
          payload: {
            code: inviteLink.link.code,
            contactsImported: false,
            signedChallenge: challengeForUser.signedChallenge,
            publicKey: challengeForUser.publicKey,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        const secondChallengeForUser = yield* generateAndSignChallenge(
          user2.mainKeyPair
        )

        const errorResponse = yield* pipe(
          app.ClubsMember.getClubContacts({
            headers: commonHeaders,
            payload: {
              clubUuid: forClubUuid,
              publicKey: challengeForUser.publicKey,
              publicKeyV2: secondChallengeForUser.publicKeyV2,
              signedChallenge: secondChallengeForUser.signedChallenge,
            },
          }),
          Effect.either
        )

        expectErrorResponse(InvalidChallengeError)(errorResponse)
      })
    )
  })

  it('Should return error 400 if user want to see members of a club he is not part of', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp
        const forClubUuid1 = generateClubUuid()
        const forClubUuid2 = generateClubUuid()

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              clubImageUrl: SOME_URL,
              name: 'someName',
              description: Option.some('someDescription'),
              membersCountLimit: 100,
              uuid: forClubUuid1,
              validUntil: CLUB_VALID_UNTIL,
              reportLimit: 10,
            },
          },
        })

        const challengeForUser1 = yield* generateAndSignChallenge(
          user1.mainKeyPair
        )

        const inviteLink1 =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClubUuid1,
            },
          })

        // user1 joins the first club
        yield* app.ClubsMember.joinClub({
          headers: commonHeaders,
          payload: {
            code: inviteLink1.link.code,
            contactsImported: false,
            signedChallenge: challengeForUser1.signedChallenge,
            publicKey: challengeForUser1.publicKey,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              clubImageUrl: SOME_URL,
              name: 'someName',
              description: Option.some('someDescription'),
              membersCountLimit: 100,
              uuid: forClubUuid2,
              validUntil: CLUB_VALID_UNTIL,
              reportLimit: 10,
            },
          },
        })

        const challengeForUser2 = yield* generateAndSignChallenge(
          user2.mainKeyPair
        )

        const inviteLink2 =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClubUuid2,
            },
          })

        // user2 joins the second club
        yield* app.ClubsMember.joinClub({
          headers: commonHeaders,
          payload: {
            code: inviteLink2.link.code,
            contactsImported: false,
            signedChallenge: challengeForUser2.signedChallenge,
            publicKey: challengeForUser2.publicKey,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        const secondChallengeForUser2 = yield* generateAndSignChallenge(
          user2.mainKeyPair
        )

        const errorResponse = yield* pipe(
          app.ClubsMember.getClubContacts({
            headers: commonHeaders,
            payload: {
              clubUuid: forClubUuid1,
              publicKey: secondChallengeForUser2.publicKey,
              publicKeyV2: secondChallengeForUser2.publicKeyV2,
              signedChallenge: secondChallengeForUser2.signedChallenge,
            },
          }),
          Effect.either
        )
        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })

  it('Should return error 404 for requesting users of non existing club', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp
        const forClubUuid = generateClubUuid()
        const notExistingClubUuid = generateClubUuid()

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              clubImageUrl: SOME_URL,
              name: 'someName',
              description: Option.some('someDescription'),
              membersCountLimit: 100,
              uuid: forClubUuid,
              validUntil: CLUB_VALID_UNTIL,
              reportLimit: 10,
            },
          },
        })

        const challengeForUser1 = yield* generateAndSignChallenge(
          user1.mainKeyPair
        )

        const inviteLink =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClubUuid,
            },
          })

        // user1 joins the club
        yield* app.ClubsMember.joinClub({
          headers: commonHeaders,
          payload: {
            code: inviteLink.link.code,
            contactsImported: false,
            signedChallenge: challengeForUser1.signedChallenge,
            publicKey: challengeForUser1.publicKey,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        const challengeForUser2 = yield* generateAndSignChallenge(
          user1.mainKeyPair
        )

        const errorResponse = yield* pipe(
          app.ClubsMember.getClubContacts({
            headers: commonHeaders,
            payload: {
              clubUuid: notExistingClubUuid,
              publicKey: challengeForUser2.publicKey,
              publicKeyV2: challengeForUser2.publicKeyV2,
              signedChallenge: challengeForUser2.signedChallenge,
            },
          }),
          Effect.either
        )

        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })

  it('Should return error 404 for non existing club member requesting other club members', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp
        const forClubUuid = generateClubUuid()

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: {
              clubImageUrl: SOME_URL,
              name: 'someName',
              description: Option.some('someDescription'),
              membersCountLimit: 100,
              uuid: forClubUuid,
              validUntil: CLUB_VALID_UNTIL,
              reportLimit: 10,
            },
          },
        })

        const inviteLink =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClubUuid,
            },
          })

        const challengeForUser1 = yield* generateAndSignChallenge(
          user1.mainKeyPair
        )

        // user1 joins the club
        yield* app.ClubsMember.joinClub({
          headers: commonHeaders,
          payload: {
            code: inviteLink.link.code,
            contactsImported: false,
            signedChallenge: challengeForUser1.signedChallenge,
            publicKey: challengeForUser1.publicKey,
            vexlNotificationToken: Option.some(
              'vexl_nt_test' as VexlNotificationToken
            ),
            publicKeyV2: Option.none(),
          },
        })

        const challengeForUser2 = yield* generateAndSignChallenge(
          user2.mainKeyPair
        )

        const errorResponse = yield* pipe(
          app.ClubsMember.getClubContacts({
            headers: commonHeaders,
            payload: {
              clubUuid: forClubUuid,
              publicKey: challengeForUser2.publicKey,
              publicKeyV2: challengeForUser2.publicKeyV2,
              signedChallenge: challengeForUser2.signedChallenge,
            },
          }),
          Effect.either
        )
        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })

  it('Should not return club members without publicKeyV2 when hiding them is enabled', async () => {
    await withEnvVar(
      'CONTACT_HIDE_USERS_WITHOUT_PUBLIC_KEY_V2',
      'true',
      async () => {
        await runPromiseInMockedEnvironment(
          Effect.gen(function* () {
            const app = yield* NodeTestingApp
            const internalApp = yield* NodeTestingInternalApp
            const forClubUuid = generateClubUuid()

            yield* internalApp.ClubsAdmin.createClub({
              payload: {
                club: {
                  clubImageUrl: SOME_URL,
                  name: 'someName',
                  description: Option.some('someDescription'),
                  membersCountLimit: 100,
                  uuid: forClubUuid,
                  validUntil: CLUB_VALID_UNTIL,
                  reportLimit: 10,
                },
              },
            })

            const {id: clubId} = yield* pipe(
              ClubsDbService,
              Effect.flatMap((clubsDb) =>
                clubsDb.findClubByUuid({uuid: forClubUuid})
              ),
              Effect.flatten
            )
            const clubMembersDb = yield* ClubMembersDbService
            const insertMember = (
              user: MockedUser,
              publicKeyV2: PublicKeyV2 | null
            ): ReturnType<typeof clubMembersDb.insertClubMember> =>
              clubMembersDb.insertClubMember({
                clubId,
                publicKey: user.mainKeyPair.publicKeyPemBase64,
                isModerator: false,
                lastRefreshedAt: new Date(),
                vexlNotificationToken: null,
                publicKeyV2,
              })

            const {publicKey: user2PublicKeyV2} = yield* generateV2KeyPair()
            yield* insertMember(user1, null)
            yield* insertMember(user2, user2PublicKeyV2)

            const challengeForUser1 = yield* generateAndSignChallenge(
              user1.mainKeyPair
            )
            const clubMembers = yield* app.ClubsMember.getClubContacts({
              headers: commonHeaders,
              payload: {
                clubUuid: forClubUuid,
                publicKey: challengeForUser1.publicKey,
                publicKeyV2: challengeForUser1.publicKeyV2,
                signedChallenge: challengeForUser1.signedChallenge,
              },
            })

            expect(clubMembers.items).toEqual([
              user2.mainKeyPair.publicKeyPemBase64,
            ])
          })
        )
      }
    )
  })
})
