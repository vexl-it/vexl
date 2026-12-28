import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import test from 'node:test'
import {
  betaPath,
  changelog,
  finalize,
  fromInputs,
  latest,
  marker,
  render,
} from './changelog.mjs'

const notes = {
  'en-US': '- Shared\n- [Android] Notifications\n- [iOS] Face ID',
  'cs-CZ': '- Společné\n- [Android] Oznámení\n- [iOS] Face ID',
}
const release = {version: '26.12.3', code: 261200300, date: '2026-12-25'}
const initial = '# Changes\n\n## [Unreleased]\n'
const first = finalize(initial, initial, release, notes)

test('filters and strips platform prefixes before measuring the store limit', () => {
  const text = render(notes)
  assert.equal(text['en-US'].android, '- Shared\n- Notifications')
  assert.equal(text['cs-CZ'].ios, '- Společné\n- Face ID')
  const long =
    '- [iOS] ' + '💬'.repeat(498) + '\n- [Android] ' + 'a'.repeat(498)
  const full = {'en-US': long, 'cs-CZ': long}
  assert.doesNotThrow(() => render(full))
  assert.throws(() => render({...full, 'cs-CZ': long + 'a'}), /cs-CZ Android/)
  assert.throws(
    () => render({...notes, 'cs-CZ': '- Missing markers'}),
    /platform markers/
  )
  assert.throws(() => render({...notes, 'en-US': '- [IOS] Typo'}), /bullet/)
  assert.throws(
    () => render({'en-US': '- [iOS] Hello', 'cs-CZ': '- [iOS] Ahoj'}),
    /Android/
  )
})

test('localized testing instructions only appear in the TestFlight beta preview', () => {
  const inputs = {
    notes: notes['en-US'],
    notes_cs: notes['cs-CZ'],
    mode: 'beta-next',
    platform: 'both',
    test_en: 'Try this',
    test_cs: 'Zkuste toto',
  }
  const {preview} = fromInputs(inputs)
  assert.match(preview['cs-CZ'].ios, /Co otestovat\nZkuste toto/)
  assert.doesNotMatch(preview['en-US'].android, /Try this/)
  assert.throws(() => fromInputs({...inputs, mode: 'promote'}))
  assert.throws(() => fromInputs({...inputs, test_cs: ''}))
})

test('same-version rebuild retains the entire prior release and post-beta entries', () => {
  const snapshot = first.replace(
    '## [Unreleased]',
    '## [Unreleased]\n\n- Tested'
  )
  const current = snapshot.replace('- Tested', '- Before\n- Tested\n- After')
  const next = {...release, code: 261200301}
  const result = finalize(current, snapshot, next, notes)
  assert.ok(
    result.includes('## [Unreleased]\n\n- Before\n- After\n\n## [26.12.3]')
  )
  assert.equal(latest(result, next).older, latest(first, release).github + '\n')
  assert.throws(() => latest(result, release), /mismatch/)
  assert.throws(
    () => finalize(first, snapshot, next, notes),
    /tested changelog entry changed/
  )
  assert.throws(() => finalize(first, initial, next, notes), /history changed/)
})

test('audit finds an unlisted commit outside mobile and stops at the promoted beta', (t) => {
  const cwd = mkdtempSync(tmpdir() + '/release-audit-')
  t.after(() => rmSync(cwd, {recursive: true, force: true}))
  const run = (command, ...args) =>
    execFileSync(command, args, {cwd, encoding: 'utf8', stdio: 'pipe'})
  const git = (...args) => run('git', ...args)
  const commit = (file, content, message) => {
    writeFileSync(cwd + '/' + file, content)
    git('add', file)
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      message
    )
  }
  mkdirSync(cwd + '/apps/mobile', {recursive: true})
  mkdirSync(cwd + '/.github')
  git('init', '-q')
  commit(changelog, initial, 'Previously published change')
  git('tag', 'v26.12.2_261200200')
  commit('shared', 'new', 'Forgotten shared feature')
  commit(betaPath, JSON.stringify({...release, platform: 'both'}), 'Beta')
  const sha = git('rev-parse', 'HEAD').trim()
  commit(changelog, initial + '\n- Future feature.\n', 'Do not ship yet')
  const audit = resolve('.agents/skills/prepare-release/scripts/audit.sh')
  const log = run('bash', audit, 'promote', 'HEAD', String(release.code))
  assert.match(log, /Forgotten shared feature/)
  assert.ok(log.includes(sha))
  assert.doesNotMatch(
    log,
    /Previously published change|Do not ship yet|Future feature/
  )
  assert.match(run('bash', audit, 'next', 'HEAD'), /Future feature/)
  assert.throws(() => run('bash', audit, 'promote', 'HEAD', '999'))
  const cli = resolve('.github/scripts/mobile/changelog.mjs')
  run(process.execPath, cli, 'check', 'HEAD^')
  commit(marker, JSON.stringify(release), 'Prepare release')
  writeFileSync(cwd + '/' + changelog, first)
  run(process.execPath, cli, 'check', 'HEAD^')
  const read = (target) => run(process.execPath, cli, target).trim()
  assert.match(read('github'), /### cs-CZ/)
  assert.equal(read('zapstore'), '- Shared\n- Notifications')
  assert.equal(read('freedomstore'), '- Shared\n- Face ID')
  assert.deepEqual(
    JSON.parse(read('android')).map((n) => n.language),
    ['en-US', 'cs-CZ']
  )
  assert.deepEqual(
    JSON.parse(read('ios')).map((n) => n.language),
    ['en-US', 'cs']
  )
  commit(changelog, first, 'Published')
  writeFileSync(cwd + '/' + changelog, first.replace('Shared', 'Changed'))
  assert.throws(
    () => run(process.execPath, cli, 'check', 'HEAD'),
    /Only append/
  )
})
