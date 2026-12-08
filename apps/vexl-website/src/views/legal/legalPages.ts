import {type LegalDocumentType} from '@vexl-next/domain/src/general/legalDocuments'

export type LegalPageKind = 'terms' | 'privacy'

export interface LegalPageInfo {
  readonly path: string
  readonly title: string
  readonly description: string
  readonly heading: string
}

export interface LegalDocumentSection {
  readonly type: LegalDocumentType
  readonly id: string
  readonly title: string
}

/**
 * Each page's path, English copy and documents in page order, with the element
 * ids links point to. The pages are English only: the English documents are
 * the binding ones, other languages are translations.
 */
export const legalPages: Record<
  LegalPageKind,
  LegalPageInfo & {readonly documents: readonly LegalDocumentSection[]}
> = {
  terms: {
    path: '/terms',
    title: 'Terms & Conditions - Vexl App',
    description:
      "Read Vexl's Terms & Conditions and Child Safety and Sex Abuse Prevention Policy for peer-to-peer Bitcoin trading in your social network.",
    heading: 'Terms & Conditions',
    documents: [
      {type: 'termsOfUse', id: 'terms', title: 'Terms of use'},
      {
        type: 'childSafety',
        id: 'child-safety-and-sex-abuse-prevention-policy',
        title: 'Child safety and sex abuse prevention policy',
      },
    ],
  },
  privacy: {
    path: '/privacy-policy',
    title: 'Privacy Policy - Vexl App',
    description:
      "Read Vexl's Privacy Policy. Learn how we protect your data with encryption and keep what we know about you to a minimum.",
    heading: 'Privacy Policy',
    documents: [
      {type: 'privacyPolicy', id: 'privacy-policy', title: 'Privacy policy'},
    ],
  },
}

/** The released apps open this page from every legal tab, so it links them all. */
export const legalIndexPage: LegalPageInfo = {
  path: '/terms-privacy',
  title: 'Terms & Privacy - Vexl App',
  description:
    "Read Vexl's Terms of use, Privacy Policy and Child Safety and Sex Abuse Prevention Policy.",
  heading: 'Terms & Privacy',
}
