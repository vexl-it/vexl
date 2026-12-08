/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  agentRules: false,
  poweredByHeader: false,
  output: 'standalone',
  // English is served from the root, other locales from their prefix
  rewrites: async () => [
    {source: '/', destination: '/en'},
    {source: '/:path((?!cs(?:/|$)|_next/|wf/).+)', destination: '/en/:path'},
  ],
  redirects: async () => [
    {source: '/en', destination: '/', permanent: true},
    {source: '/en/:path*', destination: '/:path*', permanent: true},
    // The live homepage links here, but Webflow only serves /download
    {source: '/download-old2', destination: '/download', permanent: true},
    {source: '/cs/download-old2', destination: '/cs/download', permanent: true},
    // The legal documents were one page before; links keep their #section
    {source: '/terms-privacy', destination: '/terms', permanent: true},
    // The legal pages are English only; the English documents are the binding ones
    {source: '/cs/terms-privacy', destination: '/terms', permanent: true},
    {source: '/cs/terms', destination: '/terms', permanent: true},
    {
      source: '/cs/privacy-policy',
      destination: '/privacy-policy',
      permanent: true,
    },
    // Webflow's paginated CMS lists used query parameters; page 1 needs none
    ...[
      ['blog', '27a9a69d_page'],
      ['community', '534aadfb_page'],
    ].flatMap(([list, key]) =>
      ['', '/cs'].map((prefix) => ({
        source: `${prefix}/${list}`,
        has: [{type: 'query', key, value: '(?<page>[2-9]|[1-9]\\d+)'}],
        destination: `${prefix}/${list}/page/:page`,
        permanent: true,
      }))
    ),
  ],
}

module.exports = nextConfig
