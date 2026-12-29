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
  if (scene === 'tiny') s({ folder: 'code/hello', title: 'Say hello', ago: MIN, turns: [['Say hello', 'Hello!']] })
  if (scene === 'tiny-two') { s({ folder: 'code/hello', title: 'Say hello', ago: MIN, turns: [['Say hello', 'Hello!']] }); s({ folder: 'code/todo-list', title: 'Rename a button', ago: 50 * MIN, steps: 3, turns: [['Rename the Add button to New task', 'Renamed.']] }) }
  if (scene === 'one') s({ folder: 'code/recipe-box', title: 'Add a search box to the recipe list', ago: 3 * MIN, steps: 24, turns: [['Add a search box to the recipe list', 'Added it above the list.'], ['Make it ignore accents', 'Done, “creme” now finds “crème”.']] })
  if (scene === 'two') { s({ folder: 'code/recipe-box', title: 'Add a search box to the recipe list', ago: 3 * MIN, steps: 31, turns: [['Add a search box to the recipe list', 'Added it above the list.']] }); s({ folder: 'code/garden-log', title: 'Fix the watering reminder time zone', ago: 5 * HOUR, steps: 64, turns: [['The watering reminder fires an hour early', 'It ignored summer time. Fixed.']] }) }
  if (scene === 'five') {
    const say = [['Why does this fail on Mondays?', 'The week starts on Sunday in one place and Monday in another. Fixed.']]
    s({ folder: 'code/recipe-box', title: 'Add a search box to the recipe list', ago: 2 * MIN, open: true, steps: 38, turns: [['Add a search box to the recipe list', 'Added.'], ['Now add filters', '']], subs: [sub('Find every list view'), { ...sub('Check the search is accessible', 'general-purpose', 60_000), done: false }] })
    s({ folder: 'code/recipe-box', title: 'Import recipes from a photo', ago: 26 * HOUR, steps: 120, turns: say, subs: [sub('Compare text recognition libraries'), sub('Read the image upload code'), sub('Write test photos list', 'general-purpose')] })
    s({ folder: 'code/recipe-box', title: 'Speed up the first load', ago: 4 * DAY, steps: 55, turns: say, subs: [sub('Measure bundle size')] })
    s({ folder: 'code/garden-log', title: 'Fix the watering reminder time zone', ago: 40 * MIN, steps: 84, turns: say, subs: [sub('Find where dates are parsed', 'Explore', 42 * MIN), sub('Review the fix', 'code-reviewer', 41 * MIN)] })
    s({ folder: 'code/garden-log', title: 'Chart rainfall by month', ago: 3 * DAY, steps: 30, turns: say })
    s({ folder: 'code/bike-routes', title: 'Draw hills on the route map', ago: 9 * HOUR, steps: 95, turns: say, subs: [sub('Find free elevation data'), sub('Check the map licence'), sub('Compare line smoothing methods')] })
    s({ folder: 'code/bike-routes', title: 'Export a route as GPX', ago: 6 * DAY, steps: 22, turns: say })
    s({ folder: 'code/dotfiles', title: 'Tidy the shell startup file', ago: 8 * DAY, steps: 16, turns: say })
    s({ folder: 'code/chess-notes', title: 'Parse games from a PDF', ago: 2 * DAY, steps: 70, turns: say, subs: [sub('List PDF parsers'), sub('Try three sample games')] })
    s({ folder: 'code/chess-notes', title: 'Show the board next to each move', ago: 5 * DAY, steps: 41, turns: say })
  }
  if (scene === 'busy') { // a full globe for the clip
    const work = {
      'recipe-box': ['Add a search box', 'Import recipes from a photo', 'Speed up the first load', 'Plan meals for a week', 'Print a shopping list'], 'garden-log': ['Fix the watering reminder', 'Chart rainfall by month', 'Name plants from a photo', 'Tidy the seed list'],
      'bike-routes': ['Draw hills on the map', 'Export a route as GPX', 'Avoid busy roads', 'Save favorite rides'], 'chess-notes': ['Parse games from a PDF', 'Show the board beside each move', 'Explain the opening'], 'weather-wall': ['Redesign the week view', 'Cache the forecast', 'Add a storm warning', 'Test on a tablet'],
      'pixel-editor': ['Add undo to every tool', 'Draw perfect circles', 'Export as a sprite sheet', 'Fix the color picker'], 'book-club': ['Vote on the next book', 'Send a meeting reminder', 'Import a reading list'], 'word-cards': ['Space out the reviews', 'Record a pronunciation', 'Make a daily streak'], 'star-map': ['Load 9,000 stars fast', 'Point north with the compass', 'Label the planets'], 'dotfiles': ['Tidy the shell startup'],
    }
    const jobs = ['Find where it happens', 'Read the tests', 'Compare three options', 'Check the edge cases', 'Review the change', 'Write a failing test', 'Look for slow parts', 'Check it on a phone', 'Read the docs', 'List what could break'], types = ['Explore', 'general-purpose', 'code-reviewer']
    let k = 0
    for (const [p, titles] of Object.entries(work)) for (const [i, title] of titles.entries()) { k++; s({ folder: 'code/' + p, title, ago: k % 5 === 0 ? 2 * MIN : (3 + k * 5) * HOUR, open: k % 5 === 0, steps: 6, turns: [[title, 'Done, and the tests pass.']], subs: Array.from({ length: i === 0 ? 7 : 1 + (k * 7) % 6 }, (_, j) => sub(jobs[(k + j * 3) % 10], types[(k + j) % 3], k % 5 === 0 && j < 2 ? 100_000 : undefined)) }) }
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
