import {GlobalStyles} from '@/src/components/GlobalStyles'
import {loadLegalDocuments} from '@/src/content/contentService'
import {renderMarkdown} from '@/src/content/renderMarkdown'
import {pageCopy} from '@/src/copy/pageCopy'
import {pageMetadata} from '@/src/metadata'
import {resolveLocale, type LocaleParams} from '@/src/pageParams'
import {OldNav} from '@/src/views/oldNav/OldNav'
import {type LegalDocumentType} from '@vexl-next/domain/src/general/legalDocuments'
import {Array, pipe} from 'effect'
import {type Metadata} from 'next'
import React from 'react'

export const dynamic = 'force-dynamic'

/** In page order, with the element ids links point to. */
const documents: ReadonlyArray<readonly [LegalDocumentType, string]> = [
  ['termsOfUse', 'terms'],
  ['privacyPolicy', 'privacy-policy'],
  ['childSafety', 'child-safety-and-sex-abuse-prevention-policy'],
]

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await resolveLocale(props)
  const t = pageCopy(locale, 'terms-privacy')
  return pageMetadata({
    locale,
    path: '/terms-privacy',
    title: t.text('meta.title'),
    description: t.text('meta.description'),
  })
}

export default async function TermsPrivacy(
  props: LocaleParams
): Promise<React.JSX.Element> {
  const locale = await resolveLocale(props)
  const t = pageCopy(locale, 'terms-privacy')
  const texts = await loadLegalDocuments(locale)
  return (
    <div className="page-wrapper">
      <GlobalStyles />
      <OldNav locale={locale} />
      <div className="main-wrapper">
        <div className="section is-faqs-hero">
          <div className="container is-faqs-hero">
            <div className="glassses is-faqs-hero">
              <img
                src="/wf/62fb7130b9491eced45079f8_sunglasses.webp"
                loading="lazy"
                width={97.5}
                {...t.attr('alt', 'glassesAlt')}
                className="glasses-image"
              />
            </div>
            <h1 className="h1 hero">
              {/* Live links the Czech heading to the English page */}
              {locale === 'cs' ? (
                <a href="/terms-privacy">{t('heading')}</a>
              ) : (
                t('heading')
              )}
            </h1>
          </div>
        </div>
        <div className="section is-terms">
          <div className="container is-terms">
            <div className="w-dyn-list">
              <div role="list" className="w-dyn-items">
                {pipe(
                  documents,
                  Array.map(([document, id]) => (
                    <div key={id} role="listitem" className="w-dyn-item">
                      <div id={id} className="rich-text-block-2 w-richtext">
                        {renderMarkdown(texts[document])}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
