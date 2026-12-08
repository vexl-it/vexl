import {type LegalDocumentType} from '@vexl-next/domain/src/general/legalDocuments'

export type LegalPageKind = 'terms' | 'privacy'

/**
 * Each page's path, English copy and documents in page order, with the element
 * ids links point to. The pages are English only: the English documents are
 * the binding ones, other languages are translations.
 */
export const legalPages: Record<
  LegalPageKind,
  {
    readonly path: string
    readonly title: string
    readonly description: string
    readonly heading: string
    readonly documents: ReadonlyArray<readonly [LegalDocumentType, string]>
  }
> = {
  terms: {
    path: '/terms',
    title: 'Terms & Conditions - Vexl App',
    description:
      "Read Vexl's Terms & Conditions and Child Safety and Sex Abuse Prevention Policy for peer-to-peer Bitcoin trading in your social network.",
    heading: 'Terms & Conditions',
    documents: [
      ['termsOfUse', 'terms'],
      ['childSafety', 'child-safety-and-sex-abuse-prevention-policy'],
    ],
  },
  privacy: {
    path: '/privacy-policy',
    title: 'Privacy Policy - Vexl App',
    description:
      "Read Vexl's Privacy Policy. Learn how we protect your data with encryption and keep what we know about you to a minimum.",
    heading: 'Privacy Policy',
    documents: [['privacyPolicy', 'privacy-policy']],
  },
}
