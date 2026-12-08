import {FooterBar} from '@/src/components/Footer'
import {GlobalStyles} from '@/src/components/GlobalStyles'
import {loadLegalDocuments} from '@/src/content/contentService'
import {renderMarkdown} from '@/src/content/renderMarkdown'
import {pageCopy} from '@/src/copy/pageCopy'
import {localizedPath, type Locale} from '@/src/i18n/locales'
import {pageMetadata} from '@/src/metadata'
import {OldNav} from '@/src/views/oldNav/OldNav'
import {Array, pipe} from 'effect'
import {type Metadata} from 'next'
import React from 'react'
import {legalPages, type LegalPageKind} from './legalPages'

export function legalPageMetadata(
  kind: LegalPageKind,
  locale: Locale
): Metadata {
  const t = pageCopy(locale, 'legal')
  return pageMetadata({
    locale,
    path: legalPages[kind].path,
    title: t.text(`${kind}.meta.title`),
    description: t.text(`${kind}.meta.description`),
  })
}

export async function LegalPage({
  kind,
  locale,
}: {
  readonly kind: LegalPageKind
  readonly locale: Locale
}): Promise<React.JSX.Element> {
  const t = pageCopy(locale, 'legal')
  const texts = await loadLegalDocuments(locale)
  return (
    <div className="page-wrapper">
      <GlobalStyles />
      <OldNav locale={locale} />
      <div className="main-wrapper">
        <div className="legal-back-bar">
          <div className="container is-terms">
            <a
              href={localizedPath(locale, '/')}
              className="button-text w-variant-41d64057-01e5-941d-92c6-d0f9d43977fd w-inline-block"
            >
              {t('backToHome')}
            </a>
          </div>
        </div>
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
            <h1 className="h1 hero">{t(`${kind}.heading`)}</h1>
          </div>
        </div>
        <div className="section is-terms">
          <div className="container is-terms">
            {pipe(
              legalPages[kind].documents,
              Array.map(([document, id]) => (
                <div
                  key={id}
                  id={id}
                  className="rich-text-block-2 w-richtext legal-document"
                >
                  {renderMarkdown(texts[document])}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      <div className="background-dark">
        <FooterBar locale={locale} />
      </div>
    </div>
  )
}
