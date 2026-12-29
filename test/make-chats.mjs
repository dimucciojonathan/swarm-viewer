// Writes made-up Claude Code chat files for the tests. Nothing here is anyone's real chat.
//   node test/make-chats.mjs <new empty folder> <empty|tiny|tiny-two|one|two|five|busy|large|secrets>
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
// planted secrets, joined here so scanners don't mistake this file for a leak
export const SECRETS = {
  person: 'Zebulon Quackenbush', email: 'zebulon.q@' + 'fakecorp-example.com', user: 'zquack', client: 'Globotron Industries', branch: 'feature/merger-with-hooli',
  anthropic: 'sk-' + 'ant-api03-' + 'Zz9'.repeat(12), github: 'ghp' + '_' + 'a1B2c3D4e5F6g7H8i9J0k1L2', aws: 'AKIA' + 'QWERTYUIOPASDFGH', password: 'hunter2-' + 'correcthorse', envToken: 'tok' + 'en_value_zzz_plain', card: '4242 4242' + ' 4242 4242', url: 'dbpass' + 'word77',
}

export function maker(claude, home = path.resolve('/home/' + SECRETS.user)) {
  const now = Date.now()
  /** One session. turns: [prompt, reply] pairs. subs: [{ name, type, brief, said, done, ago }] */
  return function session({ folder, title, ago, turns, subs = [], old = false, entry = 'cli', open = false, branch = 'main', steps = 1 }) {
    const cwd = path.isAbsolute(folder) ? folder : path.join(home, folder), dir = path.join(claude, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-')), sid = randomUUID()
    fs.mkdirSync(dir, { recursive: true })
    let t = now - ago - turns.length * 2 * MIN, last = null
    const lines = [], base = () => ({ parentUuid: last, isSidechain: false, userType: 'external', cwd, sessionId: sid, version: '2.1.285', gitBranch: branch, entrypoint: entry, uuid: (last = randomUUID()), timestamp: new Date((t += 20_000)).toISOString() })
    const say = (role, content, more = {}) => lines.push({ ...base(), type: role, message: { role, content, ...(role === 'assistant' ? { model: 'claude-sonnet-5', stop_reason: Array.isArray(content) && content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn' } : {}) }, ...more })
    turns.forEach(([ask, answer], i) => {
      say('user', ask, old ? {} : { promptSource: 'typed' })
      for (let k = 0; k < steps; k++) {
        const id = 'toolu_' + randomUUID().replace(/-/g, '').slice(0, 20)
        if (steps > 1) t -= 39_000 // busy sessions take a step a second or so
        say('assistant', [{ type: 'tool_use', id, name: 'Read', input: { file_path: path.join(cwd, 'src/main.js') } }])
        say('user', [{ type: 'tool_result', tool_use_id: id, content: 'ok' }])
      }
      if (i === 0) for (const s of subs) {
        const use = 'toolu_' + randomUUID().replace(/-/g, '').slice(0, 20), aid = 'a' + randomUUID().replace(/-/g, '').slice(0, 16), at = s.ago === undefined ? t : now - s.ago
        say('assistant', [{ type: 'tool_use', id: use, name: 'Agent', input: { description: s.name, subagent_type: s.type, prompt: s.brief } }])
        const row = (role, content, ms, stop) => JSON.stringify({ parentUuid: null, isSidechain: true, agentId: aid, sessionId: sid, cwd, entrypoint: entry, version: '2.1.285', uuid: randomUUID(), timestamp: new Date(at + ms).toISOString(), type: role, message: { role, content, ...(stop ? { stop_reason: stop, model: 'claude-haiku-4-5' } : {}) } }) + '\n'
        const run = row('user', s.brief, 0) + row('assistant', [{ type: 'tool_use', id: 'toolu_' + aid, name: 'Grep', input: { pattern: 'TODO' } }], 9000, 'tool_use') + (s.done === false ? '' : row('assistant', [{ type: 'text', text: s.said || 'Done.' }], 60_000, 'end_turn'))
        const to = old ? dir : path.join(dir, sid, 'subagents')
        fs.mkdirSync(to, { recursive: true })
        const f = path.join(to, `agent-${aid}.jsonl`)
        fs.writeFileSync(f, run)
        fs.utimesSync(f, new Date(at + 60_000), new Date(at + 60_000))
        if (!old) fs.writeFileSync(f.replace('.jsonl', '.meta.json'), JSON.stringify({ agentType: s.type, description: s.name, toolUseId: use, spawnDepth: 1, model: 'haiku', finished: s.done !== false }))
      }
      if (!(open && i === turns.length - 1)) say('assistant', [{ type: 'text', text: answer }])
    })
    if (title) lines.push({ type: 'ai-title', aiTitle: title, sessionId: sid })
    const file = path.join(dir, sid + '.jsonl'), end = new Date(t)
    fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n')
    fs.utimesSync(file, end, end)
    return { file, sid, cwd }
  }
}

const sub = (name, type = 'Explore', ago) => ({ name, type, brief: `${name}. Report back in a few lines.`, said: `${name}: finished.`, ago })
export function make(claude, scene, home) {
  fs.mkdirSync(path.join(claude, 'projects'), { recursive: true })
  const s = maker(claude, home)
  if (scene === 'tiny') s({ folder: 'code/web-app', title: 'Say hello', ago: MIN, turns: [['Say hello', 'Hello!']] })
  if (scene === 'tiny-two') { s({ folder: 'code/web-app', title: 'Say hello', ago: MIN, turns: [['Say hello', 'Hello!']] }); s({ folder: 'code/docs-site', title: 'Fix a broken link', ago: 50 * MIN, steps: 3, turns: [['Fix the broken link on the install page', 'Fixed.']] }) }
  if (scene === 'one') s({ folder: 'code/web-app', title: 'Fix the flaky checkout test', ago: 3 * MIN, steps: 24, turns: [['The checkout test fails about one run in five. Find out why and fix it', 'It clicked Pay before the total had loaded. It waits for the total now.'], ['Run it 50 times to be sure', '50 of 50 passed.']] })
  if (scene === 'two') { s({ folder: 'code/web-app', title: 'Fix the flaky checkout test', ago: 3 * MIN, steps: 31, turns: [['The checkout test fails about one run in five. Find out why and fix it', 'It clicked Pay before the total had loaded. It waits for the total now.']] }); s({ folder: 'code/api-server', title: 'Migrate users to the new schema', ago: 5 * HOUR, steps: 64, turns: [['Write the migration that moves users to the new schema, with a way back', 'Written, with a rollback. Both ran cleanly on the test copy.']] }) }
  if (scene === 'five') {
    const say = [['Why does this only fail in CI?', 'CI runs in UTC and the test assumed local time. Fixed.']]
    s({ folder: 'code/api-server', title: 'Speed up the orders endpoint', ago: 2 * MIN, open: true, steps: 38, turns: [['GET /orders takes 4 seconds. Get it under 300 ms', 'The slow part is one query.'], ['Add the index and measure again', '']], subs: [sub('Find the slow query'), { ...sub('Review the index change', 'code-reviewer', 60_000), done: false }] })
    s({ folder: 'code/api-server', title: 'Migrate users to the new schema', ago: 26 * HOUR, steps: 120, turns: say, subs: [sub('List every query on users'), sub('Write the rollback'), sub('Test the migration on a copy', 'general-purpose')] })
    s({ folder: 'code/api-server', title: 'Rate limit the login route', ago: 4 * DAY, steps: 55, turns: say, subs: [sub('Compare rate limit libraries')] })
    s({ folder: 'code/web-app', title: 'Fix the flaky checkout test', ago: 40 * MIN, steps: 84, turns: say, subs: [sub('Run the test 50 times', 'general-purpose', 42 * MIN), sub('Review the fix', 'code-reviewer', 41 * MIN)] })
    s({ folder: 'code/web-app', title: 'Upgrade to the new router', ago: 3 * DAY, steps: 30, turns: say })
    s({ folder: 'code/mobile-app', title: 'Fix the crash on cold start', ago: 9 * HOUR, steps: 95, turns: say, subs: [sub('Read the crash reports'), sub('Find what runs before login'), sub('Write a failing test')] })
    s({ folder: 'code/mobile-app', title: 'Add push notifications', ago: 6 * DAY, steps: 22, turns: say })
    s({ folder: 'code/docs-site', title: 'Update the API reference', ago: 8 * DAY, steps: 16, turns: say })
    s({ folder: 'code/infra', title: 'Cut the build time in half', ago: 2 * DAY, steps: 70, turns: say, subs: [sub('Time every build step'), sub('Check the cache settings')] })
    s({ folder: 'code/infra', title: 'Alert when the queue backs up', ago: 5 * DAY, steps: 41, turns: say })
  }
  if (scene === 'busy') { // a full globe for the clip
    const work = {
      'api-server': ['Review the auth pull request', 'Migrate users to the new schema', 'Speed up /orders', 'Rate limit the login route', 'Add cursor pagination', 'Return clearer errors', 'Drop the old v1 routes', 'Validate webhook signatures'],
      'web-app': ['Fix the flaky checkout test', 'Upgrade to the new router', 'Trim the main bundle', 'Add keyboard support to menus', 'Fix the layout shift on load', 'Move forms to the new validator', 'Cache the product list'],
      'mobile-app': ['Fix the crash on cold start', 'Add push notifications', 'Sync drafts offline', 'Update the release build', 'Support larger text sizes', 'Shrink the app download'],
      infra: ['Cut the build time in half', 'Alert when the queue backs up', 'Rotate the staging certificates', 'Move cron jobs to the scheduler', 'Pin the base images', 'Test the database restore'],
      'data-pipeline': ['Backfill the events table', 'Find the duplicate rows', 'Retry failed imports', 'Document the schema', 'Split the nightly job', 'Check for late data'],
      'billing-service': ['Handle failed renewals', 'Round tax the same way everywhere', 'Replay missed webhooks', 'Test plan downgrades', 'Export invoices as CSV', 'Log every price change'],
      'auth-service': ['Add passkey sign-in', 'Expire old sessions', 'Fix the redirect loop', 'Audit the permission checks', 'Shorten token lifetimes', 'Write tests for sign-out'],
      'search-service': ['Reindex without downtime', 'Tune typo matching', 'Log slow searches', 'Add filters by date', 'Compare ranking changes', 'Cut memory use'],
      'design-system': ['Fix focus rings in dark mode', 'Convert icons to components', 'Document the date picker', 'Check color contrast', 'Remove unused styles', 'Add a table component'],
      'docs-site': ['Update the API reference', 'Check every code sample', 'Write the upgrade guide', 'Fix broken links', 'Add a quickstart', 'Speed up the docs build'],
      'admin-panel': ['Add bulk edit', 'Show the audit log', 'Fix the slow users table', 'Limit exports by role', 'Add saved filters', 'Clean up old feature flags'],
      'cli-tools': ['Add shell completion', 'Print errors as JSON', 'Support config files', 'Speed up startup', 'Test on older versions', 'Add a dry run'],
    }
    const jobs = ['Find every caller', 'Read the failing tests', 'Compare three libraries', 'Check the edge cases', 'Review the diff', 'Write a failing test', 'Profile the slow path', 'Trace the error in the logs', 'Read the migration docs', 'List what could break'], types = ['Explore', 'general-purpose', 'code-reviewer']
    let k = 0
    for (const [p, titles] of Object.entries(work)) for (const [i, title] of titles.entries()) { k++; const on = k % 3 === 0; s({ folder: 'code/' + p, title, ago: on ? 2 * MIN : (3 + k * 5) * HOUR, open: on, steps: 6, turns: [[title, 'Done, and the tests pass.']], subs: Array.from({ length: i === 0 ? 20 : 7 + (k * 7) % 11 }, (_, j) => sub(jobs[(k + j * 3) % 10], types[(k + j) % 3], on && j < 2 ? 100_000 : undefined)) }) }
  }
  if (scene === 'large') {
    const pad = 'All tests pass. '.repeat(40)
    for (let p = 0; p < 60; p++) for (let k = 0; k < 1 + ((p * 7) % 19); k++) s({ folder: `code/project-${p}`, title: `Task ${k + 1} of project ${p}`, ago: ((p * 13 + k * 31) % 600) * HOUR + 10 * MIN, old: p % 9 === 0, turns: Array.from({ length: 6 }, (_, i) => [`Step ${i} of task ${k}`, pad]), subs: Array.from({ length: (p * k) % 11 }, (_, i) => sub(`Check part ${i + 1}`)) })
    const big = s({ folder: 'code/project-1', title: 'A very long session', ago: 20 * MIN, turns: [['Read everything', 'ok']] }) // one file of about 300 MB
    const line = JSON.stringify({ type: 'user', isSidechain: false, uuid: 'x', timestamp: new Date(Date.now() - 30 * HOUR).toISOString(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'x'.repeat(1 << 20) }] } }) + '\n'
    const old = fs.readFileSync(big.file, 'utf8'), fd = fs.openSync(big.file, 'w')
    fs.writeSync(fd, old.split('\n')[0] + '\n')
    for (let i = 0; i < 300; i++) fs.writeSync(fd, line)
    fs.writeSync(fd, old.split('\n').slice(1).join('\n')); fs.closeSync(fd)
  }
  if (scene === 'secrets') {
    const x = SECRETS, all = `${x.person} <${x.email}> of ${x.client}. key ${x.anthropic} and ${x.github}, ${x.aws}. password: "${x.password}" MY_API_TOKEN=${x.envToken} card ${x.card} postgres://admin:${x.url}@db.example.com/x`
    s({ folder: 'work/' + x.client.replace(' ', '-'), title: `Merge plan for ${x.client} by ${x.person}`, ago: 2 * MIN, open: true, branch: x.branch, turns: [[all, all], [all, all]], subs: [{ name: `Email ${x.email} about ${x.client}`, type: `${x.user}-reviewer`, brief: all, said: all, ago: 90_000 }] })
    s({ folder: 'work/open-notes', title: `Notes from ${x.person}`, ago: 30 * MIN, turns: [[`Ask ${x.person} about ${x.client}`, all]], subs: [{ name: 'Tidy ' + x.branch, type: 'Explore', brief: all, said: all, ago: 31 * MIN }] })
    fs.writeFileSync(path.join(claude, 'CLAUDE.md'), `# Rules\n\nI am ${x.person}. ${all}\n`)
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , to, scene] = process.argv
  if (!to || (fs.existsSync(to) && fs.readdirSync(to).length)) { console.error('Give a new or empty folder, so no real chats are touched.'); process.exit(1) }
  make(path.resolve(to), scene || 'five')
  console.log(`Made-up chats (${scene || 'five'}) are in ${to}`)
}
