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
import test from 'node:test'
import {fileURLToPath} from 'node:url'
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
const githubFile = (text) =>
  JSON.stringify({
    encoding: 'base64',
    content: Buffer.from(text).toString('base64'),
  })
const reviewers = (ids) => githubFile(JSON.stringify(ids))
const bot = {type: 'Bot', id: 374721416, login: 'vexl-mobile-prepare[bot]'}
const releasePR = {
  number: 1,
  merged_at: 'date',
  merge_commit_sha: 'merged',
  base: {ref: 'main'},
  head: {
    repo: {full_name: 'vexl-it/vexl'},
    ref: 'release/mobile-head',
    sha: 'head',
  },
  user: bot,
}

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
  */pulls) echo "$PULLS" ;;
  */reviews*) echo '[[{"commit_id":"head","state":"APPROVED","user":{"id":1,"login":"a","type":"User"}},{"commit_id":"head","state":"APPROVED","user":{"id":2,"login":"b","type":"User"}}]]' ;;
  */actions/runs/123/artifacts) echo "$ARTIFACTS" ;;
  */files) echo "$FILES" ;;
  */git/commits/merged) echo "$MERGED" ;;
  */git/commits/*) echo '{"tree":{"sha":"same"}}' ;;
  */commits?sha=*) echo '[{"sha":"${sha}"}]' ;;
  */contents/.github/scripts/mobile/reviewers.json?ref=refs/heads/main) echo "$REVIEWERS" ;;
  */contents/${release}?ref=head) echo "$APPROVED_MARKER" ;;
  */contents/${changelog}?ref=head) echo "$APPROVED_LOG" ;;
  */contents/*) echo '${githubFile(initial)}' ;;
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
    MERGED: '{"tree":{"sha":"same"}}',
    ARTIFACTS: JSON.stringify({
      artifacts: [{name: 'staging-apk-head', expired: false}],
    }),
    PULLS: JSON.stringify([releasePR]),
    REVIEWERS: reviewers([1, 2]),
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

test('only the registered preparation bot can author a release PR', (t) => {
  const {run} = fixture(t)
  run('prepare beta-rebuild', {PLATFORM: 'android'})
  for (const change of [{id: 1}, {login: 'other[bot]'}, {type: 'User'}]) {
    const PULLS = JSON.stringify([{...releasePR, user: {...bot, ...change}}])
    assert.throws(() => run('authorize-beta', {PULLS}), /Expected the merged/)
  }
})

test('production OTA refuses removed reviewers and missing reviewer data', (t) => {
  const {run} = fixture(t)
  const ota = {
    PULLS: JSON.stringify([
      {...releasePR, head: {...releasePR.head, ref: 'release/ota-fix'}},
    ]),
  }
  assert.match(run('authorize-ota', ota), /version=26.12.3/)
  assert.throws(
    () => run('authorize-ota', {...ota, REVIEWERS: reviewers([1, 3])}),
    /Two current/
  )
  assert.throws(
    () => run('authorize-ota', {...ota, REVIEWERS: '{}'}),
    /Cannot read/
  )
})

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
    () =>
      run('authorize-beta', {
        REVIEWERS: reviewers([1, 3]),
        MOBILE_RELEASE_REVIEWERS: 'a,b',
      }),
    /Two current/
  )
  assert.match(run('authorize-beta'), /platforms=\["android"\]/)
  assert.throws(
    () => run('authorize-beta', {MERGED: '{"tree":{"sha":"different"}}'}),
    /Merged tree differs/
  )
  assert.throws(() => run('authorize'), /Unexpected release PR files/)
})

const bilingual = {
  RELEASE_NOTES: '- Shared\n- [Android] Notifications\n- [iOS] Face ID',
  NOTES_CS: '- Společné\n- [Android] Oznámení\n- [iOS] Face ID',
}

test('beta PR previews show only localized release notes for each platform', (t) => {
  const {run, read} = fixture(t)
  run('prepare beta-rebuild', {
    ...bilingual,
    TESTFLIGHT_GROUP: 'team',
  })
  const [android, ios] = read('body').split('## TestFlight · iOS')
  assert.match(android, /Google Play · Android/)
  assert.match(android, /- Shared\n    - Notifications/)
  assert.match(android, /- Společné\n    - Oznámení/)
  assert.doesNotMatch(android, /Face ID/)
  assert.equal(
    ios.trim(),
    '### en-US\n\n    - Shared\n    - Face ID\n\n### cs-CZ\n\n    - Společné\n    - Face ID'
  )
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
    () => run('authorize', {...promotion, REVIEWERS: reviewers([1, 3])}),
    /Two current/
  )
  const snapshot = (path) => githubFile(read(path))
  const approved = {
    ...promotion,
    MERGED: '{"tree":{"sha":"different"}}',
    APPROVED_MARKER: snapshot(release),
    APPROVED_LOG: snapshot(changelog),
  }
  write(
    changelog,
    read(changelog).replace('Later change.', 'Even later change.')
  )
  const output = run('authorize', approved)
  assert.match(output, new RegExp('source=' + sha))
  assert.match(
    output,
    /builds=\[\{"platform":"android","profile":"productionApk"\}\]/
  )
  write(changelog, read(changelog).replace('A feature.', 'Unapproved.'))
  assert.throws(() => run('authorize', approved), /Promotion differs/)
  write(release, read(release) + ' ')
  assert.throws(
    () =>
      run('authorize-sync', {...approved, APPROVED_LOG: snapshot(changelog)}),
    /Promotion differs/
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
  assert.throws(
    () => run('authorize-sync', {...approval, REVIEWERS: reviewers([1, 3])}),
    /Two current/
  )
  const result = run('authorize', approval)
  assert.match(result, /source=merged/)
  assert.match(result, /code=261200302/)
  assert.deepEqual(JSON.parse(result.match(/builds=(.*)/)[1]), [
    {platform: 'ios', profile: 'production'},
    {platform: 'android', profile: 'production'},
    {platform: 'android', profile: 'productionApk'},
  ])
})

test('staging submits only the requested stores and builds an APK only on request', (t) => {
  const {cwd, env, read, write} = fixture(t)
  write(
    'pnpm',
    `#!/bin/sh
echo '{"version":"26.12.3","android":{"versionCode":261200300},"ios":{"buildNumber":"261200300"}}'
`
  )
  write(
    'eas',
    `#!/bin/sh
set -eu
test "$ENV_PRESET" = stage
if [ "$3" = ios ]; then test ! -f credentials/google.json; fi
if [ "$5" = staging ] && [ "$3" != ios ]; then test -s credentials/google.json; fi
echo "$*" >> calls
jq -n --arg platform "$3" --arg profile "$5" '
  (if $platform == "all" then ["android","ios"] else [$platform] end) |
  map({platform:ascii_upcase, buildProfile:$profile, gitCommitHash:"merged", status:"FINISHED",
       appVersion:"26.12.3", appBuildVersion:"261200300", artifacts:{buildUrl:"fixture"}})'
`
  )
  write('curl', '#!/bin/sh\nexit 0\n')
  function stage(platform, apk = false) {
    write('calls', '')
    execFileSync(
      'bash',
      [fileURLToPath(new URL('./build.sh', import.meta.url))],
      {
        cwd,
        env: {
          ...env,
          GITHUB_STEP_SUMMARY: cwd + '/summary',
          PROFILE: 'staging',
          PLATFORM: platform,
          GOOGLE_SERVICE_ACCOUNT: platform === 'ios' ? '' : '{}',
          INCLUDE_STAGING_APK: String(apk),
        },
      }
    )
    assert.ok(!existsSync(cwd + '/credentials/google.json'))
    return read('calls').trim().split('\n')
  }
  for (const platform of ['android', 'ios', 'all'])
    assert.deepEqual(stage(platform), [
      `build --platform ${platform} --profile staging --non-interactive --wait --json --auto-submit`,
    ])
  const calls = stage('all', true)
  assert.equal(calls.length, 2)
  assert.match(calls[1], /--profile stagingApk /)
  assert.doesNotMatch(calls[1], /--auto-submit/)
})

function testFlightFixture(t, alias, id) {
  const {run, read, write, cwd, env} = fixture(t)
  const mapping = {MOBILE_BETA_GROUPS: JSON.stringify({[alias]: id})}
  run('prepare beta-rebuild', {...mapping, TESTFLIGHT_GROUP: alias})
  run('authorize-beta', mapping)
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
  function distribute(attributes, others = [], mode = 'beta') {
    const data = [{id, attributes}, ...others]
    const result = execFileSync(
      'bash',
      [fileURLToPath(new URL('./apple.sh', import.meta.url)), mode],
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
    return mode === 'check-group'
      ? result.toString().trim()
      : read('assignment').trim()
  }
  return {distribute, read, run}
}

test('production assigns only the configured production TestFlight group', (t) => {
  const {distribute, run} = testFlightFixture(t, 'team', group)
  run('prepare rebuild')
  assert.ok(
    distribute({}, [], 'testflight').endsWith(
      '--group ' + publicGroup + ' --submit --confirm'
    )
  )
})

test('CZ champions allows public enrollment and Vexl devs can receive builds automatically', (t) => {
  const cz = '41b9871b-96be-478a-a555-3827ca0585bf'
  const devs = '44b5be5c-ab50-4b88-bba1-cc341213a53f'
  const {distribute} = testFlightFixture(t, 'czchampions', cz)
  const linked = {isInternalGroup: false, publicLinkEnabled: true}
  const automatic = {isInternalGroup: true, hasAccessToAllBuilds: true}
  const others = [
    {id: devs, attributes: automatic},
    {id: publicGroup, attributes: linked},
  ]
  assert.equal(distribute(linked, others, 'check-group'), 'external')
  assert.throws(() =>
    distribute({isInternalGroup: false}, others, 'check-group')
  )
  assert.ok(
    distribute(linked, others).endsWith('--group ' + cz + ' --submit --confirm')
  )
  for (const other of [
    {id: group, attributes: automatic},
    {id: devs, attributes: {...automatic, isInternalGroup: false}},
  ])
    assert.throws(() => distribute(linked, [other]), /automatic distribution/)
})

test('TestFlight checks group IDs even when the alias is czchampions', (t) => {
  const {distribute, read} = testFlightFixture(t, 'czchampions', group)
  const external = {
    isInternalGroup: false,
    publicLinkEnabled: true,
    hasAccessToAllBuilds: null,
  }
  assert.ok(
    distribute({isInternalGroup: true}, [
      {id: publicGroup, attributes: external},
    ]).endsWith('--group ' + group)
  )
  assert.match(read('test-notes'), /--locale en-US --whats-new - A feature/)
  assert.match(read('test-notes'), /--locale cs --whats-new - Nová funkce/)
  assert.ok(
    distribute({isInternalGroup: false, publicLinkEnabled: false}).endsWith(
      '--group ' + group + ' --submit --confirm'
    )
  )
  assert.throws(
    () => distribute({isInternalGroup: false, publicLinkEnabled: true}),
    /public TestFlight link/
  )
  for (const attributes of [
    {hasAccessToAllBuilds: true},
    {isInternalGroup: true},
    {},
  ])
    assert.throws(
      () =>
        distribute({isInternalGroup: true}, [{id: publicGroup, attributes}]),
      /automatic distribution/
    )
})

function playFixture(t, mode) {
  const {run, write, read, cwd, env} = fixture(t)
  const beta = mode === 'beta'
  if (beta) run('prepare beta-rebuild', {PLATFORM: 'android'})
  else run('prepare rebuild')
  write(
    'curl',
    `#!/bin/sh
case "$*" in
  */edits) echo '{"id":"edit"}' ;;
  *"-X PUT"*/tracks/internal) while [ "$1" != -d ]; do shift; done; printf '%s' "$2" > payload ;;
  */tracks/internal) echo "$INTERNAL" ;;
  */tracks/production) echo "$PRODUCTION" ;;
  *":commit?"*) echo ok ;;
  *) exit 99 ;;
esac
`
  )
  const execute = (releases) =>
    execFileSync(
      'bash',
      [fileURLToPath(new URL('./play.sh', import.meta.url)), mode],
      {
        cwd,
        stdio: 'pipe',
        encoding: 'utf8',
        env: {
          ...env,
          PLAY_TOKEN: 'test',
          VERSION_CODE: '261200301',
          INTERNAL: beta ? JSON.stringify({track: 'internal', releases}) : '{}',
          PRODUCTION: JSON.stringify({track: 'production', releases}),
        },
      }
    )
  return {execute, read, cwd}
}

test('Play beta notes update only the matching internal build and preserve other fields', (t) => {
  const {execute, read, cwd} = playFixture(t, 'beta')
  const draft = {status: 'draft', versionCodes: ['261200302']}
  const update = (...codes) =>
    execute([
      draft,
      ...codes.map((code) => ({
        name: 'Keep',
        versionCodes: [code],
        status: 'completed',
      })),
    ])
  assert.throws(() => update('261200300'))
  assert.throws(() => update('261200301', '261200301'))
  assert.ok(!existsSync(cwd + '/payload'))
  update('261200301')
  const [untouched, build] = JSON.parse(read('payload')).releases
  assert.deepEqual(untouched, draft)
  assert.equal(build.name, 'Keep')
  assert.deepEqual(build.releaseNotes, [
    {language: 'en-US', text: '- A feature.'},
    {language: 'cs-CZ', text: '- Nová funkce.'},
  ])
})

test('only a completed Play rollout counts as already published', (t) => {
  const {execute} = playFixture(t, 'production')
  const publish = (status) => execute([{status, versionCodes: ['261200301']}])
  assert.match(publish('completed'), /Already on the production track/)
  for (const status of ['halted', 'inProgress', 'draft'])
    assert.throws(() => publish(status))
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
