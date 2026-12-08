import {FooterBar} from '@/src/components/Footer'
import {GlobalStyles} from '@/src/components/GlobalStyles'
import {loadLegalDocuments} from '@/src/content/contentService'
import {renderMarkdown} from '@/src/content/renderMarkdown'
import {pageCopy} from '@/src/copy/pageCopy'
import {pageMetadata} from '@/src/metadata'
import {OldNav} from '@/src/views/oldNav/OldNav'
import {Array, pipe, Record} from 'effect'
import {type Metadata} from 'next'
import React from 'react'
import {
  legalIndexPage,
  legalPages,
  type LegalPageInfo,
  type LegalPageKind,
} from './legalPages'

export function legalPageMetadata({
  path,
  title,
  description,
}: LegalPageInfo): Metadata {
  return pageMetadata({
    locale: 'en',
    path,
    title,
    description,
    publishedLocales: ['en'],
  })
}

function LegalPageLayout({
  heading,
  children,
}: {
  readonly heading: string
  readonly children: React.ReactNode
}): React.JSX.Element {
  const t = pageCopy('en', 'shared')
  return (
    <div className="page-wrapper">
      <GlobalStyles />
      <OldNav locale="en" />
      <div className="main-wrapper">
        <div className="legal-back-bar">
          <div className="container is-terms">
            <a
              href="/"
              className="button-text w-variant-41d64057-01e5-941d-92c6-d0f9d43977fd w-inline-block"
            >
              ← Back to Home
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
                {...t.attr('alt', 'footer.glassesAlt')}
                className="glasses-image"
              />
            </div>
            <h1 className="h1 hero">{heading}</h1>
          </div>
        </div>
        <div className="section is-terms">
          <div className="container is-terms">{children}</div>
        </div>
      </div>
      <div className="background-dark">
        <FooterBar locale="en" />
      </div>
    </div>
  )
}

export async function LegalPage({
  kind,
}: {
  readonly kind: LegalPageKind
}): Promise<React.JSX.Element> {
  const texts = await loadLegalDocuments()
  return (
    <LegalPageLayout heading={legalPages[kind].heading}>
      {pipe(
        legalPages[kind].documents,
        Array.map(({type, id}) => (
          <div
            key={id}
            id={id}
            className="rich-text-block-2 w-richtext legal-document"
          >
            {renderMarkdown(texts[type])}
          </div>
        ))
      )}
    </LegalPageLayout>
  )
}

export function LegalIndexPage(): React.JSX.Element {
  return (
    <LegalPageLayout heading={legalIndexPage.heading}>
      <ul className="rich-text-block-2 w-richtext">
        {pipe(
          Record.values(legalPages),
          Array.flatMap(({path, documents}) =>
            pipe(
              documents,
              Array.map(({id, title}) => (
                <li key={id}>
                  <a href={documents.length > 1 ? `${path}#${id}` : path}>
                    {title}
                  </a>
                </li>
              ))
            )
          )
        )}
      </ul>
    </LegalPageLayout>
  )
}
