import {VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {
  OfferPublicPart,
  SymmetricKey,
} from '@vexl-next/domain/src/general/offers'
import {Effect, Schema} from 'effect'
import {aesGCMIgnoreTagDecrypt} from '../../utils/crypto'
import encryptOfferPublicPayload from './encryptOfferPublicPayload'

const symmetricKey = Schema.decodeSync(SymmetricKey)('symmetric-key')
const vexlNotificationToken = Schema.decodeSync(VexlNotificationToken)(
  'vexl_nt_token'
)

const publicFields = {
  offerPublicKey: 'fixture-public-key',
  location: [],
  offerDescription: 'offer',
  amountBottomLimit: 0,
  amountTopLimit: 100,
  feeState: 'WITHOUT_FEE',
  feeAmount: 0,
  locationState: ['ONLINE'],
  paymentMethod: ['BANK'],
  btcNetwork: ['LIGHTING'],
  currency: 'CZK',
  spokenLanguages: ['ENG'],
  offerType: 'SELL',
  activePriceState: 'NONE',
  activePriceValue: 0,
  activePriceCurrency: 'CZK',
  active: true,
  groupUuids: [],
}
const publicPart = Schema.decodeUnknownSync(OfferPublicPart)(publicFields)

const encryptAndDecrypt = async (
  offerPublicPart: OfferPublicPart
): Promise<unknown> =>
  await Effect.runPromise(
    encryptOfferPublicPayload({offerPublicPart, symmetricKey}).pipe(
      Effect.flatMap((encrypted) =>
        aesGCMIgnoreTagDecrypt(symmetricKey)(encrypted.substring(1))
      ),
      Effect.map((json) => JSON.parse(json))
    )
  )

it('preserves both legacy and current fields in the encrypted public payload', async () => {
  expect(
    await encryptAndDecrypt({...publicPart, vexlNotificationToken})
  ).toEqual({
    ...publicFields,
    active: 'true',
    locationV2: [],
    locationState: 'ONLINE',
    locationStateV2: ['ONLINE'],
    vexlNotificationToken,
    fcmCypher: vexlNotificationToken,
  })
})

it('omits fcmCypher when there is no vexl notification token', async () => {
  expect(await encryptAndDecrypt(publicPart)).not.toHaveProperty('fcmCypher')
})
