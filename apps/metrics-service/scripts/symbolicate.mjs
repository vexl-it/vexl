// Run offline against trusted release artifacts. Reports never select a path or command.
import {execFileSync} from 'node:child_process'
import {globSync, readFileSync} from 'node:fs'
import {SourceMap} from 'node:module'
import {basename, resolve} from 'node:path'
import pg from 'pg'

const root = resolve(process.argv[2])
const run = (tool, ...args) =>
  execFileSync(tool, args, {encoding: 'utf8', timeout: 10000}).trim()
const indexes = new Map()
const files = (pattern) =>
  globSync(pattern, {cwd: root}).map((name) => resolve(root, name))

for (const path of files('**/*.map')) {
  const id = basename(path, '.map')
  const bundle = /^[a-f0-9-]{36}$/.test(id)
    ? id
    : JSON.parse(readFileSync(path, 'utf8')).debugId
  if (!bundle) continue
  let map
  indexes.set(bundle, ([line, column]) => {
    map ??= new SourceMap(JSON.parse(readFileSync(path, 'utf8')))
    const entry = map.findEntry(Number(line) - 1, Number(column))
    if (!entry.originalSource) return
    const source = entry.originalSource.replace(
      /^.*\/(apps|packages|node_modules)\//,
      '$1/'
    )
    return `${source}:${entry.originalLine + 1}:${entry.originalColumn + 1}`
  })
}
for (const path of files('**/*.dSYM/Contents/Resources/DWARF/*')) {
  for (const match of run('dwarfdump', '--uuid', path).matchAll(
    /UUID: ([0-9A-F-]+) \((\w+)\)/gi
  )) {
    const [, uuid, arch] = match
    indexes.set(uuid.replaceAll('-', '').toLowerCase(), ([offset], index) => {
      // Unwound frames point just past the call that led to the crash.
      const pc = BigInt('0x' + offset)
      const address = index > 0 && pc > 0n ? pc - 1n : pc
      return run(
        'atos',
        '-arch',
        arch,
        '-o',
        path,
        '-l',
        '0x100000000',
        '0x' + (0x100000000n + address).toString(16)
      )
    })
  }
}
for (const path of files('**/*.so')) {
  const id = run('llvm-readelf', '-n', path).match(
    /Build ID: ([a-f0-9]+)/i
  )?.[1]
  if (id)
    indexes.set(id.toLowerCase(), ([offset]) =>
      run('llvm-addr2line', '-Cfp', '-e', path, '0x' + offset)
    )
}
const db = new pg.Client({
  connectionString: process.env.DIAGNOSTICS_DATABASE_URL,
})
if (!process.env.DIAGNOSTICS_DATABASE_URL)
  throw new Error('Set DIAGNOSTICS_DATABASE_URL')
await db.connect()
try {
  const {rows} = await db.query(
    `SELECT DISTINCT report->'stack' AS stack, locations
     FROM diagnostic_reports
     WHERE locations IS NULL OR locations ?| ARRAY(
       SELECT jsonb_array_elements_text(report->'stack'->'frames')
     )`
  )
  let count = 0
  for (const {stack, locations: previous} of rows) {
    const current = previous ?? stack.frames
    const locations = stack.frames.map((frame, index) => {
      if (current[index] !== frame) return current[index]
      const [id, ...args] = frame.split(':')
      const lookup = indexes.get(id === 'js' ? stack.bundle : id)
      if (!lookup || !args.every((value) => /^[0-9a-f]{1,16}$/.test(value)))
        return frame
      const location = lookup(args, index)
      return !location || /^(0x|\?\?)/.test(location)
        ? frame
        : location.replace(/ at .*\//, ' at ')
    })
    if (locations.every((value, i) => value === current[i])) continue
    await db.query(
      `UPDATE diagnostic_reports SET locations = $1::jsonb
       WHERE report->'stack' = $2::jsonb AND locations IS NOT DISTINCT FROM $3::jsonb`,
      [
        JSON.stringify(locations),
        JSON.stringify(stack),
        previous && JSON.stringify(previous),
      ]
    )
    count++
  }
  console.log(`Resolved ${count} of ${rows.length} pending stacks`)
} finally {
  await db.end()
}
