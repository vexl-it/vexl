import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const localesRoot = path.join(packageRoot, 'locales')
const defaultOutputRoot = path.join(packageRoot, 'src')

// App locales are bundled; extra locales are committed translations not enabled yet.
export const APP_LOCALES = [
  ['en', '🇬🇧'],
  ['cs', '🇨🇿'],
  ['de', '🇩🇪'],
  ['fr', '🇫🇷'],
  ['it', '🇮🇹'],
  ['pt', '🇵🇹'],
  ['pl', '🇵🇱'],
  ['es', '🇪🇸'],
  ['sk', '🇸🇰'],
  ['bg', '🇧🇬'],
  ['ja', '🇯🇵'],
  ['nl', '🇳🇱'],
  ['sw', '🇰🇪'],
  ['zh', '🇨🇳'],
]
export const EXTRA_LOCALES = [
  ['ar', '🇸🇦'],
  ['fa', '🇮🇷'],
  ['fi', '🇫🇮'],
  ['id', '🇮🇩'],
  ['no', '🇳🇴'],
  ['pcm', '🇳🇬'],
  ['sv', '🇸🇪'],
  ['tr', '🇹🇷'],
  ['uk', '🇺🇦'],
]

const HEADER =
  '// GENERATED FILE — do not edit. Regenerate with `pnpm generate` in packages/localization.'
const IGNORED_FILES = new Set(['infoPlist'])

function importName(locale, fileName) {
  return `${locale}${fileName[0].toUpperCase()}${fileName.slice(1)}`
}

function getGroups(locale) {
  return fs
    .readdirSync(path.join(localesRoot, locale))
    .filter((fileName) => fileName.endsWith('.json'))
    .map((fileName) => path.basename(fileName, '.json'))
    .filter((fileName) => !IGNORED_FILES.has(fileName))
    .sort((left, right) => left.localeCompare(right))
}

function renderImports(locales, groupsByLocale) {
  return locales
    .flatMap(([locale]) =>
      groupsByLocale
        .get(locale)
        .map(
          (fileName) =>
            `import ${importName(locale, fileName)} from '../locales/${locale}/${fileName}.json'`
        )
    )
    .sort((left, right) => left.localeCompare(right))
    .join('\n')
}

function renderCatalog(name, locales) {
  const entries = locales.map(([locale]) => `  ${locale},`).join('\n')
  return `export const ${name} = {\n${entries}\n} as const`
}

function renderLocale(locale, flag, groups, includeFlag = true) {
  const lines = [`export const ${locale} = {`]
  if (includeFlag) lines.push(`  flag: '${flag}',`)
  lines.push(`  localeName: '${includeFlag ? locale : 'en_dev'}',`)
  lines.push(...groups.map((group) => `  ...${importName(locale, group)},`))
  lines.push('} as const')
  return lines.join('\n')
}

function generateAppTranslations() {
  const groupsByLocale = new Map(
    APP_LOCALES.map(([locale]) => [locale, getGroups(locale)])
  )
  const localeExports = APP_LOCALES.map(([locale, flag]) =>
    renderLocale(locale, flag, groupsByLocale.get(locale))
  ).join('\n\n')
  const devExport = renderLocale(
    'en',
    '',
    groupsByLocale.get('en'),
    false
  ).replace('export const en =', 'export const dev =')

  return `${HEADER}\n\n${renderImports(APP_LOCALES, groupsByLocale)}\n\n${localeExports}\n\n${devExport}\n\ntype PluralFormKey = \`\${string}_one\` | \`\${string}_other\`\ntype PluralBaseKey<K> = K extends \`\${infer B}_one\` | \`\${infer B}_other\`\n  ? B\n  : never\nexport type PluralTranslationKey = PluralBaseKey<keyof typeof dev>\nexport type TranslationKey =\n  | Exclude<keyof typeof dev, PluralFormKey>\n  | PluralTranslationKey\n${renderCatalog('appLocaleCatalogs', APP_LOCALES)}\nexport type AppLocale = keyof typeof appLocaleCatalogs\n`
}

function generateExtraTranslations() {
  const groupsByLocale = new Map(
    EXTRA_LOCALES.map(([locale]) => [locale, getGroups(locale)])
  )
  const localeExports = EXTRA_LOCALES.map(([locale, flag]) =>
    renderLocale(locale, flag, groupsByLocale.get(locale))
  ).join('\n\n')

  return `${HEADER}\n\n${renderImports(EXTRA_LOCALES, groupsByLocale)}\n\n${localeExports}\n\n${renderCatalog('extraLocaleCatalogs', EXTRA_LOCALES)}\n`
}

export function generateTranslations(outputRoot = defaultOutputRoot) {
  fs.mkdirSync(outputRoot, {recursive: true})
  fs.writeFileSync(
    path.join(outputRoot, 'translations.ts'),
    generateAppTranslations()
  )
  fs.writeFileSync(
    path.join(outputRoot, 'extraTranslations.ts'),
    generateExtraTranslations()
  )
}

if (
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  generateTranslations()
}
