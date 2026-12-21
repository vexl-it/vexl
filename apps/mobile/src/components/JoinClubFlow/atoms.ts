import {Effect, Schema} from 'effect'
import {type BarcodeScanningResult, Camera} from 'expo-camera'
import {atom} from 'jotai'

import {type ClubInfo} from '@vexl-next/domain/src/general/clubs'
import {LINK_TYPE_JOIN_CLUB} from '../../utils/deepLinks/domain'
import {
  InvalidDeepLinkError,
  parseDeepLink,
} from '../../utils/deepLinks/parseDeepLink'
import {getImageFromGalleryAndTryToResolveThePermissionsAlongTheWay} from '../../utils/imagePickers'
import {translationAtom} from '../../utils/localization/I18nProvider'
import {toCommonErrorMessage} from '../../utils/useCommonErrorMessages'
import {showErrorAlert} from '../ErrorAlert'

export class ScanningQrCodeFromLibraryError extends Schema.TaggedError<ScanningQrCodeFromLibraryError>(
  'ScanningQrCodeFromLibraryError'
)('ScanningQrCodeFromLibraryError', {message: Schema.String}) {}

interface ClubToJoin {
  readonly club: ClubInfo
  readonly isModerator: boolean
}

export const clubToJoinAtom = atom<ClubToJoin | null>(null)

export const handleCodeScannedActionAtom = atom(
  null,
  (get, set, barcodeScanningResult: BarcodeScanningResult) => {
    const {t} = get(translationAtom)
    return Effect.gen(function* (_) {
      const {data: scanResult} = barcodeScanningResult
      const {searchParams: linkData} = yield* _(parseDeepLink(scanResult))

      if (linkData.type !== LINK_TYPE_JOIN_CLUB) {
        return yield* _(
          new InvalidDeepLinkError({
            cause: new Error('Invalid link type'),
            originalLink: scanResult,
          })
        )
      }

      set(clubToJoinAtom, null)
      return linkData.code
    }).pipe(
      Effect.catchAll((e) => {
        if (e._tag === 'InvalidDeepLinkError') {
          showErrorAlert({
            title: t('common.errorWhileReadingQrCode'),
            error: e,
          })

          return Effect.succeed(false)
        }

        showErrorAlert({
          title: t('common.somethingWentWrong'),
          description:
            toCommonErrorMessage(e, t) ??
            t('common.somethingWentWrongDescription'),
          error: e,
        })

        return Effect.succeed(false)
      })
    )
  }
)

export const getClubQrCodeFromDeviceImageLibraryActionAtom = atom(
  null,
  (get, set) => {
    const {t} = get(translationAtom)

    return Effect.gen(function* (_) {
      const image = yield* _(
        getImageFromGalleryAndTryToResolveThePermissionsAlongTheWay({
          aspect: [1, 1],
        })
      )

      const barcodeScanningResult = yield* _(
        Effect.tryPromise(
          async () => await Camera.scanFromURLAsync(image.uri, ['qr'])
        )
      )

      if (barcodeScanningResult.length === 0) {
        return yield* _(
          Effect.fail(
            new ScanningQrCodeFromLibraryError({
              message:
                'Error scanning QR code from library, QR code is invalid, file is corrupted or not a QR code',
            })
          )
        )
      }

      if (barcodeScanningResult[0])
        return yield* _(
          set(handleCodeScannedActionAtom, barcodeScanningResult[0])
        )

      return false
    }).pipe(
      Effect.catchAll((e) => {
        if (e._tag === 'ScanningQrCodeFromLibraryError') {
          showErrorAlert({
            title: t('clubs.errorScanningQrCodeFromLibrary'),
            error: e,
          })
        }

        if (
          e._tag === 'UnknownException' ||
          (e._tag === 'ImagePickerError' && e.reason !== 'NothingSelected')
        )
          showErrorAlert({
            title: t('common.somethingWentWrong'),
            description:
              toCommonErrorMessage(e, t) ??
              t('common.somethingWentWrongDescription'),
            error: e,
          })

        return Effect.succeed(false)
      })
    )
  }
)
