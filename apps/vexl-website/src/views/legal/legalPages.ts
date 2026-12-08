import {type LegalDocumentType} from '@vexl-next/domain/src/general/legalDocuments'

export type LegalPageKind = 'terms' | 'privacy'

/** Each page's path and its documents in page order, with the element ids links point to. */
export const legalPages: Record<
  LegalPageKind,
  {
    readonly path: string
    readonly documents: ReadonlyArray<readonly [LegalDocumentType, string]>
  }
> = {
  terms: {
    path: '/terms',
    documents: [
      ['termsOfUse', 'terms'],
      ['childSafety', 'child-safety-and-sex-abuse-prevention-policy'],
    ],
  },
  privacy: {
    path: '/privacy-policy',
    documents: [['privacyPolicy', 'privacy-policy']],
  },
}

export const legalPagePath = (kind: LegalPageKind): string =>
  legalPages[kind].path
