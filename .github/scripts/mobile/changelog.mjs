import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

export const changelog = 'apps/mobile/CHANGELOG.md'
export const marker = '.github/mobile-release.json'
export const betaPath = '.github/mobile-beta.json'
const locales = ['en-US', 'cs-CZ']
const header = '## [Unreleased]'
const read = (path) => readFileSync(path, 'utf8')
const json = (path) => JSON.parse(read(path))

function bullets(text) {
  if (typeof text !== 'string' || !text.trim())
    throw new Error('Missing release notes')
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const match = /^- (?:\[(Android|iOS)\] )?([^\s\[].*)$/.exec(line)
      if (!match)
        throw new Error(
          'Expected one bullet per line with optional [Android] or [iOS]'
        )
      return {platform: match[1], text: match[2].trimEnd()}
    })
}

export function render(notes, platform = 'both', testing) {
  if (!['android', 'ios', 'both'].includes(platform))
    throw new Error('Invalid platform')
  const result = {}
  let expected
  for (const locale of locales) {
    const entries = bullets(notes[locale])
    const markers = entries.map((e) => e.platform || '*').join(',')
    if (expected && markers !== expected)
      throw new Error(
        'Match the English and Czech bullets and platform markers in order'
      )
    expected = markers
    result[locale] = {}
    for (const os of ['Android', 'iOS']) {
      if (platform !== 'both' && platform !== os.toLowerCase()) continue
      const summary = entries
        .filter((e) => !e.platform || e.platform === os)
        .map((e) => '- ' + e.text)
        .join('\n')
      if (!summary || [...summary].length > 500)
        throw new Error(
          locale + ' ' + os + ' needs 1–500 characters after filtering'
        )
      let body = summary
      if (testing && os === 'iOS') {
        if (!testing[locale]?.trim())
          throw new Error('Provide testing instructions in both languages')
        body +=
          '\n\n' +
          (locale === 'en-US' ? 'What to test' : 'Co otestovat') +
          '\n' +
          testing[locale].trim()
        if ([...body].length > 4000)
          throw new Error('TestFlight notes too long')
      }
      result[locale][os.toLowerCase()] = body
    }
  }
  return result
}

export function fromInputs({
  notes,
  notes_cs,
  test_en,
  test_cs,
  platform,
  mode,
}) {
  const normalize = (value) => value?.trim().replaceAll('\r\n', '\n')
  const localized = {'en-US': normalize(notes), 'cs-CZ': normalize(notes_cs)}
  const testing =
    test_en || test_cs ? {'en-US': test_en, 'cs-CZ': test_cs} : undefined
  if (testing && (!mode.startsWith('beta-') || platform === 'android'))
    throw new Error('Testing instructions are only for TestFlight betas')
  return {
    notes: localized,
    testing,
    preview: render(localized, platform, testing),
  }
}

function split(text) {
  const parts = text.split(/^## \[Unreleased\]$/m)
  if (parts.length !== 2) throw new Error('Expected one Unreleased heading')
  const [unreleased, ...history] = parts[1].split(/(?=^## \[)/m)
  if (unreleased.trim()) bullets(unreleased)
  return {
    intro: parts[0],
    pending: unreleased.trim(),
    history: history.join(''),
  }
}

function heading({version, date, code}) {
  return `## [${version}] - ${date} (${code})`
}

export function finalize(current, snapshot, release, notes) {
  const {intro, pending, history} = split(current)
  const tested = split(snapshot)
  if (history !== tested.history)
    throw new Error('Release history changed since beta')
  const remaining = pending ? pending.split('\n') : []
  if (tested.pending) {
    for (const line of tested.pending.split('\n')) {
      const index = remaining.indexOf(line)
      if (index < 0)
        throw new Error(
          'A tested changelog entry changed. Reconcile before promotion.'
        )
      remaining.splice(index, 1)
    }
  }
  render(notes)
  const entry = heading(release) + '\n\n' + formatNotes(notes)
  return (
    [intro + header, remaining.join('\n'), entry, history.trimEnd()]
      .filter(Boolean)
      .join('\n\n') + '\n'
  )
}

export function formatPreview(preview, github) {
  const block = (text) => text.replace(/^/gm, '    ')
  const sections = []
  for (const [platform, store, other] of [
    ['android', 'Google Play · Android', 'Zapstore'],
    ['ios', 'TestFlight · iOS', 'FreedomStore'],
  ]) {
    if (!preview['en-US'][platform]) continue
    sections.push('## ' + store)
    for (const locale of locales) {
      const label =
        github && locale === 'en-US'
          ? locale + ' · also used by ' + other
          : locale
      sections.push('### ' + label, block(preview[locale][platform]))
    }
  }
  if (github) sections.push('## GitHub release', block(github))
  return sections.join('\n\n')
}

function formatNotes(notes) {
  return locales
    .map((locale) => '### ' + locale + '\n\n' + notes[locale])
    .join('\n\n')
}

export function latest(text, release) {
  const {history} = split(text)
  const [entry, ...older] = history.split(/(?=^## \[)/m)
  const [title, enTitle, en, csTitle, cs, ...rest] = entry
    .trimEnd()
    .split(/\n\n/)
  if (
    title !== heading(release) ||
    !/^\d{4}-\d\d-\d\d$/.test(release.date) ||
    rest.length !== 0 ||
    enTitle !== '### en-US' ||
    csTitle !== '### cs-CZ'
  )
    throw new Error('Release notes mismatch')
  const notes = {'en-US': en, 'cs-CZ': cs}
  return {
    github: entry.trimEnd(),
    localized: render(notes),
    older: older.join(''),
  }
}

function check(ref) {
  const current = read(changelog)
  if (
    !execFileSync('git', ['ls-tree', '--name-only', ref, '--', changelog], {
      encoding: 'utf8',
    }).trim()
  ) {
    if (split(current).history)
      throw new Error('Start with an empty release history')
    return
  }
  const previous = execFileSync('git', ['show', ref + ':' + changelog], {
    encoding: 'utf8',
  })
  const before = split(previous)
  const after = split(current)
  const changed = execFileSync(
    'git',
    ['diff', '--name-only', ref, '--', marker],
    {encoding: 'utf8'}
  ).trim()
  const history = changed ? latest(current, json(marker)).older : after.history
  if (before.history !== history || after.intro !== before.intro)
    throw new Error('Only append new releases and edit Unreleased bullets')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , command, argument] = process.argv
  if (command === 'check') {
    check(argument)
  } else if (command === 'preview') {
    console.log(JSON.stringify(fromInputs(json(argument)).preview, null, 2))
  } else {
    const beta = argument === 'beta' ? json(betaPath) : null
    const release = beta ? null : latest(read(changelog), json(marker))
    const localized = beta
      ? render(beta.notes, beta.platform, beta.testing)
      : release.localized
    if (
      (command === 'ios' || command === 'android') &&
      !localized['en-US'][command]
    )
      throw new Error('Platform missing from approved beta')
    if (command === 'github') console.log(release.github)
    else if (command === 'zapstore') console.log(localized['en-US'].android)
    else if (command === 'freedomstore') console.log(localized['en-US'].ios)
    else if (command === 'ios' || command === 'android') {
      console.log(
        JSON.stringify(
          locales.map((locale) => ({
            language: command === 'ios' && locale === 'cs-CZ' ? 'cs' : locale,
            text: localized[locale][command],
          }))
        )
      )
    } else throw new Error('Unknown changelog command')
  }
}
