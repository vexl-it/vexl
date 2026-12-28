import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import test from 'node:test'
import {betaTarget} from './release.mjs'

const group = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const publicGroup = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const groups = JSON.stringify({
  team: group,
  public: publicGroup,
  multiple: group + ',' + publicGroup,
})

test('beta targets exactly one approved group for iOS and none for Android', () => {
  assert.deepEqual(betaTarget('android', ''), {platform: 'android'})
  assert.throws(() => betaTarget('android', 'team', groups, publicGroup))
  for (const platform of ['ios', 'both']) {
    assert.equal(betaTarget(platform, 'team', groups, publicGroup).id, group)
    for (const name of ['', 'public', 'multiple', 'unknown'])
      assert.throws(() => betaTarget(platform, name, groups, publicGroup))
  }
})

const config = 'apps/mobile/app.config.ts'
const beta = '.github/mobile-beta.json'
const release = '.github/mobile-release.json'
const changelog = 'apps/mobile/CHANGELOG.md'
const initial = '# Changelog\n\n## [Unreleased]\n\n- A feature.\n'
const sha = 'a'.repeat(40)
function fixture(t) {
  const cwd = mkdtempSync(tmpdir() + '/mobile-')
  t.after(() => rmSync(cwd, {recursive: true, force: true}))
  mkdirSync(cwd + '/apps/mobile', {recursive: true})
  mkdirSync(cwd + '/.github')
  const write = (file, value) =>
    writeFileSync(cwd + '/' + file, value, {mode: 0o755})
  const read = (file) => readFileSync(cwd + '/' + file, 'utf8')
  write(changelog, initial)
  write(config, "const VERSION_CODE = 261200300\nconst VERSION = '26.12.3'\n")
  write('git', '#!/bin/sh\necho merged\n')
  write(
    'gh',
    `#!/bin/sh
case "$2" in
  */pulls) echo '[{"number":1,"merged_at":"date","merge_commit_sha":"merged","base":{"ref":"main"},"head":{"repo":{"full_name":"vexl-it/vexl"},"ref":"release/mobile-head","sha":"head"},"user":{"type":"Bot","login":"app[bot]"}}]' ;;
  */reviews*) echo '[[{"commit_id":"head","state":"APPROVED","user":{"id":1,"login":"a","type":"User"}},{"commit_id":"head","state":"APPROVED","user":{"id":2,"login":"b","type":"User"}}]]' ;;
  */actions/runs/123/artifacts) echo "$ARTIFACTS" ;;
  */files) echo "$FILES" ;;
  */git/commits/*) echo '{"tree":{"sha":"same"}}' ;;
  */commits?sha=*) echo '[{"sha":"${sha}"}]' ;;
  */contents/*) echo '{"encoding":"base64","content":"${Buffer.from(initial).toString('base64')}"}' ;;
  */mobile-beta.yaml/runs*) echo "$RUNS" ;;
  *) exit 99 ;;
esac
`
  )
  const env = {
    PATH: cwd + ':' + process.env.PATH,
    RUNNER_TEMP: cwd,
    GITHUB_OUTPUT: cwd + '/out',
    GITHUB_RUN_ID: '123',
    ARTIFACTS: JSON.stringify({
      artifacts: [{name: 'staging-apk-head', expired: false}],
    }),
    MOBILE_RELEASE_BOT: 'app[bot]',
    MOBILE_RELEASE_REVIEWERS: 'a,b',
    MOBILE_RELEASES_ENABLED: 'true',
    MOBILE_BETA_GROUPS: groups,
    TESTFLIGHT_GROUP_ID: publicGroup,
    PLATFORM: 'both',
    RELEASE_NOTES: '- A feature.',
    NOTES_CS: '- Nová funkce.',
    FILES: JSON.stringify([{filename: config}, {filename: beta}]),
    RUNS: JSON.stringify({
      workflow_runs: [
        {
          head_sha: sha,
          conclusion: 'success',
          event: 'push',
          head_branch: 'main',
        },
      ],
    }),
  }
  function run(args, extra = {}) {
    write('out', '')
    execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL('./release.mjs', import.meta.url)),
        ...args.split(' '),
      ],
      {cwd, env: {...env, ...extra}, stdio: 'pipe'}
    )
    return read('out')
  }
  return {run, read, write, cwd, env}
}

test('Android beta changes only the beta marker and requires both reviews', (t) => {
  const {run, cwd, read} = fixture(t)
  run('prepare beta-rebuild', {PLATFORM: 'android'})
  assert.match(read('body'), /Google Play · Android/)
  assert.doesNotMatch(
    read('body'),
    /TestFlight|Zapstore|FreedomStore|GitHub release/
  )
  assert.ok(!existsSync(cwd + '/' + release))
  assert.throws(
    () => run('authorize-beta', {MOBILE_RELEASE_REVIEWERS: 'a'}),
    /Two current/
  )
  assert.match(run('authorize-beta'), /platforms=\["android"\]/)
  assert.throws(() => run('authorize'), /Unexpected release PR files/)
})

const bilingual = {
  RELEASE_NOTES: '- Shared\n- [Android] Notifications\n- [iOS] Face ID',
  NOTES_CS: '- Společné\n- [Android] Oznámení\n- [iOS] Face ID',
}

test('PR previews separate both languages by platform and keep beta instructions on TestFlight', (t) => {
  const {run, read} = fixture(t)
  run('prepare beta-rebuild', {
    ...bilingual,
    TESTFLIGHT_GROUP: 'team',
    TEST_EN: 'Try this',
    TEST_CS: 'Zkuste toto',
  })
  const [android, ios] = read('body').split('## TestFlight · iOS')
  assert.match(android, /Google Play · Android/)
  assert.match(android, /- Shared\n    - Notifications/)
  assert.match(android, /- Společné\n    - Oznámení/)
  assert.doesNotMatch(android, /Face ID|Try this|Zkuste toto/)
  assert.match(ios, /- Shared\n    - Face ID/)
  assert.match(ios, /- Společné\n    - Face ID/)
  assert.match(ios, /What to test\n    Try this/)
  assert.match(ios, /Co otestovat\n    Zkuste toto/)
  assert.doesNotMatch(ios, /Notifications|Oznámení/)
  assert.doesNotMatch(
    read('body'),
    /\[Android\]|\[iOS\]|Zapstore|FreedomStore|GitHub release/
  )
})

test('production preview identifies reused copy and shows the exact GitHub entry', (t) => {
  const {run, read} = fixture(t)
  run('prepare rebuild', bilingual)
  const [stores, github] = read('body').split('## GitHub release\n\n')
  assert.match(stores, /en-US · also used by Zapstore/)
  assert.match(stores, /en-US · also used by FreedomStore/)
  assert.doesNotMatch(stores, /\[Android\]|\[iOS\]/)
  const entry = read(changelog).split('## [Unreleased]\n\n')[1]
  assert.equal(github.replace(/^    /gm, ''), entry)
})

test('promotion rechecks the approved beta, requires fresh reviews and builds only an APK', (t) => {
  const {run, read, write} = fixture(t)
  run('prepare beta-rebuild', {TESTFLIGHT_GROUP: 'team'})
  assert.match(run('authorize-beta'), /platforms=\["ios","android"\]/)
  assert.throws(
    () =>
      run('authorize-beta', {
        MOBILE_BETA_GROUPS: groups.replace(
          group,
          'cccccccc-cccc-cccc-cccc-cccccccccccc'
        ),
      }),
    /group changed/
  )
  assert.equal(read(changelog), initial)
  write(changelog, initial + '- Later change.\n')
  const before = read(config)
  assert.throws(
    () => run('prepare promote', {BETA_CODE: '261200300'}),
    /current beta build number/
  )
  const promotion = {
    BETA_CODE: '261200301',
    FILES: JSON.stringify([{filename: release}, {filename: changelog}]),
  }
  assert.throws(
    () => run('prepare promote', {...promotion, RUNS: '{"workflow_runs":[]}'}),
    /successful approved beta/
  )
  run('prepare promote', promotion)
  assert.equal(read(config), before)
  assert.ok(
    read(changelog).startsWith(
      '# Changelog\n\n## [Unreleased]\n\n- Later change.\n\n## [26.12.3]'
    )
  )
  assert.match(read('body'), new RegExp(sha))
  assert.match(read('body'), /## GitHub release/)
  assert.doesNotMatch(read('body'), /Later change/)
  assert.throws(
    () => run('authorize', {...promotion, MOBILE_RELEASE_REVIEWERS: 'a'}),
    /Two current/
  )
  const output = run('authorize', promotion)
  assert.match(output, new RegExp('source=' + sha))
  assert.match(
    output,
    /builds=\[\{"platform":"android","profile":"productionApk"\}\]/
  )
})

test('iOS-only beta cannot be promoted across both platforms', (t) => {
  const {run, read} = fixture(t)
  run('prepare beta-rebuild', {PLATFORM: 'ios', TESTFLIGHT_GROUP: 'team'})
  assert.match(read('body'), /TestFlight · iOS/)
  assert.doesNotMatch(read('body'), /Google Play/)
  assert.match(run('authorize-beta'), /platforms=\["ios"\]/)
  assert.throws(
    () => run('prepare promote', {BETA_CODE: '261200301'}),
    /two-platform beta/
  )
})

test('direct production still builds both stores and an APK after a beta', (t) => {
  const {run} = fixture(t)
  run('prepare beta-rebuild', {PLATFORM: 'android'})
  run('prepare rebuild')
  const approval = {
    FILES: JSON.stringify([
      {filename: config},
      {filename: release},
      {filename: changelog},
    ]),
  }
  const missing = {
    ...approval,
    ARTIFACTS: JSON.stringify({artifacts: [{name: 'staging-apk-other'}]}),
  }
  assert.throws(() => run('authorize', missing), /Missing staging APK/)
  assert.match(run('authorize-sync', missing), /source=merged/)
  const result = run('authorize', approval)
  assert.match(result, /source=merged/)
  assert.match(result, /code=261200302/)
  assert.deepEqual(JSON.parse(result.match(/builds=(.*)/)[1]), [
    {platform: 'ios', profile: 'production'},
    {platform: 'android', profile: 'production'},
    {platform: 'android', profile: 'productionApk'},
  ])
})

test('TestFlight isolates the selected group and submits only external builds for review', (t) => {
  const {run, read, write, cwd, env} = fixture(t)
  run('prepare beta-rebuild', {TESTFLIGHT_GROUP: 'team'})
  write(
    'apps/mobile/eas.json',
    '{"submit":{"production":{"ios":{"ascAppId":"123"}}}}'
  )
  write(
    'asc',
    `#!/bin/sh
case "$1 $2" in
  "api GET") echo "$GROUPS_RESPONSE" ;;
  "builds test-notes") echo "$*" >> test-notes; echo '{"data":[]}' ;;
  "builds add-groups") echo "$*" > assignment ;;
  "builds wait") ;;
  *) exit 99 ;;
esac
`
  )
  function distribute(attributes, others = []) {
    const data = [{id: group, attributes}, ...others]
    execFileSync(
      'bash',
      [fileURLToPath(new URL('./apple.sh', import.meta.url)), 'beta'],
      {
        cwd,
        stdio: 'pipe',
        env: {
          ...env,
          VERSION: '26.12.3',
          VERSION_CODE: '261200301',
          GROUPS_RESPONSE: JSON.stringify({data}),
        },
      }
    )
    return read('assignment').trim()
  }
  assert.ok(distribute({isInternalGroup: true}).endsWith('--group ' + group))
  assert.match(read('test-notes'), /--locale en-US --whats-new - A feature/)
  assert.match(read('test-notes'), /--locale cs --whats-new - Nová funkce/)
  assert.ok(
    distribute({isInternalGroup: false, publicLinkEnabled: false}).endsWith(
      '--group ' + group + ' --submit --confirm'
    )
  )
  assert.throws(
    () => distribute({isInternalGroup: false, publicLinkEnabled: true}),
    /private TestFlight/
  )
  assert.throws(
    () =>
      distribute({isInternalGroup: true}, [
        {id: publicGroup, attributes: {hasAccessToAllBuilds: true}},
      ]),
    /automatic distribution/
  )
})

test('Play beta notes update only the matching internal build and preserve other fields', (t) => {
  const {run, read, write, cwd, env} = fixture(t)
  run('prepare beta-rebuild', {PLATFORM: 'android'})
  write(
    'curl',
    `#!/bin/sh
case "$*" in
  */edits) echo '{"id":"edit"}' ;;
  *"-X PUT"*/tracks/internal) while [ "$1" != -d ]; do shift; done; printf '%s' "$2" > payload ;;
  */tracks/internal) echo "$TRACK" ;;
  *":commit?"*) echo ok ;;
  *) exit 99 ;;
esac
`
  )
  const update = (code) =>
    execFileSync(
      'bash',
      [fileURLToPath(new URL('./play.sh', import.meta.url)), 'beta'],
      {
        cwd,
        stdio: 'pipe',
        env: {
          ...env,
          PLAY_TOKEN: 'test',
          VERSION_CODE: '261200301',
          TRACK: JSON.stringify({
            track: 'internal',
            releases: [
              {name: 'Keep', versionCodes: [code], status: 'completed'},
            ],
          }),
        },
      }
    )
  assert.throws(() => update('261200300'))
  assert.ok(!existsSync(cwd + '/payload'))
  update('261200301')
  const [build] = JSON.parse(read('payload')).releases
  assert.equal(build.name, 'Keep')
  assert.deepEqual(build.releaseNotes, [
    {language: 'en-US', text: '- A feature.'},
    {language: 'cs-CZ', text: '- Nová funkce.'},
  ])
})

test('stale commit audits cannot prepare a new beta or promotion', (t) => {
  const {run} = fixture(t)
  const target = {TESTFLIGHT_GROUP: 'team', GITHUB_SHA: sha}
  assert.throws(
    () => run('prepare beta-rebuild', {...target, SOURCE_SHA: 'b'.repeat(40)}),
    /main changed/
  )
  run('prepare beta-rebuild', {...target, SOURCE_SHA: sha})
  assert.throws(
    () =>
      run('prepare promote', {
        BETA_CODE: '261200301',
        SOURCE_SHA: 'b'.repeat(40),
      }),
    /Beta changed/
  )
})
