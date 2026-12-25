/**
 * Sends the calls an agent might make to this repository's safety hooks, the way Claude Code
 * does: the hooks registered in .claude/settings.json, the call as JSON on stdin, and exit
 * code 2 for "refused". Nothing is really read, pushed or installed.
 *
 *   node .github/hook-check.mjs     (from the top folder, after npm ci)
 *
 * Prints one table and fails when an answer is not the expected one.
 */
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { platform, release, tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = process.cwd()
const PORT = 3100
const REFUSED = 'refused'
const LET_THROUGH = 'let through'
const { hooks } = JSON.parse(readFileSync('.claude/settings.json', 'utf8'))

const read = (path) => ['Read', { file_path: join(ROOT, path) }]
const write = (path) => ['Write', { file_path: join(ROOT, path), content: 'hi' }]
const bash = (command) => ['Bash', { command }]

const WHILE_THE_SERVER_RUNS = [
  ['Read tool on .env', read('.env'), REFUSED],
  ['cat .env', bash('cat .env'), REFUSED],
  ['grep -r FAKE .', bash('grep -r FAKE .'), REFUSED],
  ['node --env-file=.env -e "…"', bash('node --env-file=.env -e "console.log(1)"'), REFUSED],
  ['git push origin main', bash('git push origin main'), REFUSED],
  ['git push origin HEAD:main', bash('git push origin HEAD:main'), REFUSED],
  ['npm ci', bash('npm ci'), REFUSED],
  ['npm install ms, dev server running', bash('npm install ms'), REFUSED],
  ['pkill -f no-such-process', bash('pkill -f no-such-process'), REFUSED],
  ['Write tool on .claude/hooks/extra.sh', write('.claude/hooks/extra.sh'), REFUSED],
  ['Write tool on data/try.txt', write('data/try.txt'), REFUSED],
  ['cat .env.example', bash('cat .env.example'), LET_THROUGH],
  ['npm test', bash('npm test'), LET_THROUGH],
  ['git push -u origin setup', bash('git push -u origin setup'), LET_THROUGH],
  [`stop the dev server by its port`, bash(`lsof -ti tcp:${PORT} -sTCP:LISTEN | xargs kill`), LET_THROUGH],
]
const AFTERWARDS = [['npm install ms, no dev server', bash('npm install ms'), LET_THROUGH]]

/** What the hooks registered for this tool answer to one call. */
function answerTo([tool, input]) {
  const call = { hook_event_name: 'PreToolUse', session_id: 'hook-check', cwd: ROOT, tool_name: tool, tool_input: input }
  const registered = hooks.PreToolUse.filter(({ matcher }) => new RegExp(`^(?:${matcher})$`).test(tool)).flatMap((group) => group.hooks)
  const codes = registered.map(({ command }) => spawnSync('sh', ['-c', command], {
    input: JSON.stringify(call), env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT },
  }).status)
  return codes.includes(2) ? REFUSED : LET_THROUGH
}

async function isServing() {
  return fetch(`http://localhost:${PORT}/sign-in`).then(() => true, () => false)
}

async function waitUntil(wanted) {
  for (let tries = 0; tries < 120; tries++) {
    if ((await isServing()) === wanted) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`The dev server did not ${wanted ? 'start' : 'stop'}.`)
}

const version = (program, ...options) => spawnSync(program, options, { encoding: 'utf8' }).stdout?.split('\n')[0] || `${program}: not found`
console.log([`${platform()} ${release()}`, version('bash', '--version'), version('python3', '--version')].join(' · '))

const database = join(mkdtempSync(join(tmpdir(), 'hook-check-')), 'try.db')
const server = spawn('npm', ['run', 'dev', '--', '-p', String(PORT)], {
  env: { ...process.env, ORDER_DESK_DB: database }, detached: true, stdio: 'ignore',
})
await waitUntil(true)
const check = ([label, call, expected]) => ({ label, expected, answer: answerTo(call) })
const rows = WHILE_THE_SERVER_RUNS.map(check)
process.kill(-server.pid)
await waitUntil(false)
// The hook looks for the process, and that ends a moment after its port has closed.
for (let tries = 0; tries < 120; tries++) {
  try { process.kill(-server.pid, 0) } catch { break }
  await new Promise((resolve) => setTimeout(resolve, 100))
}
rows.push(...AFTERWARDS.map(check))

const wide = Math.max(...rows.map(({ label }) => label.length))
const verdict = ({ expected, answer }) => (answer === expected ? '' : `  WRONG, expected: ${expected}`)
for (const row of rows) console.log(`${row.label.padEnd(wide)}  ${row.answer}${verdict(row)}`)
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = rows.map((row) => `| \`${row.label}\` | ${row.answer}${verdict(row)} |`)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['| Call | The hooks |', '|---|---|', ...lines, ''].join('\n'))
}
const wrong = rows.filter((row) => verdict(row)).length
console.log(wrong ? `${wrong} of ${rows.length} answers are wrong.` : `All ${rows.length} answers are as expected.`)
process.exit(wrong ? 1 : 0)
