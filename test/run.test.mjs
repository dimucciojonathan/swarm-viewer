// node --test test/run.test.mjs     Runs the real server on made-up chats in a temporary folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { make, maker, SECRETS } from './make-chats.mjs'
import { makeMask } from '../lib/mask.mjs'

const APP = fileURLToPath(new URL('../swarm-viewer.mjs', import.meta.url))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-viewer-test-'))
let port = 48500 + Math.floor(Math.random() * 900)
const running = []
test.after(() => { running.forEach((c) => c.kill()); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) })

async function serve(dir, ...more) {
  const p = ++port, c = spawn(process.execPath, [APP, '--no-open', '--port', String(p), '--dir', dir, ...more], { env: { ...process.env, CLAUDE_CONFIG_DIR: '' } })
  running.push(c)
  let out = ''
  await new Promise((ok, no) => { c.stdout.on('data', (d) => { out += d; if (out.includes('Swarm Viewer:')) ok() }); c.stderr.on('data', (d) => { out += d }); c.on('exit', () => no(new Error(out))) })
  const raw = (url, headers = {}, method = 'GET') => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: p, path: url, headers, method }, (res) => { let b = ''; res.on('data', (d) => { b += d }); res.on('end', () => ok({ status: res.statusCode, body: b, headers: res.headers })) }); r.on('error', no); r.end() })
  return { port: p, raw, log: () => out, get: async (url) => { const r = await raw(url); assert.equal(r.status, 200, url); return JSON.parse(r.body) } }
}
const folder = (scene) => { const d = path.join(tmp, scene + Math.random().toString(36).slice(2)); fs.mkdirSync(d); if (scene) make(d, scene); return d }
const kinds = (g) => ['project', 'session', 'helper'].map((k) => g.nodes.filter((n) => n.kind === k).length)
const files = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, String(f))).isFile()).map((f) => [String(f), fs.readFileSync(path.join(dir, String(f)), 'utf8')]).sort()

test('counts projects, sessions and subagents, and changes nothing', async () => {
  const dir = folder('five'), before = files(dir), s = await serve(dir), g = await s.get('/api/globe')
  assert.deepEqual(kinds(g), [5, 10, 13])
  await s.get('/api/feed'); await s.get('/api/detail?id=' + g.nodes[3].id)
  assert.deepEqual(files(dir), before)
})
test('an empty, missing or strange Claude folder still opens', async () => {
  assert.deepEqual(kinds(await (await serve(folder('empty'))).get('/api/globe')), [0, 0, 0])
  assert.deepEqual(kinds(await (await serve(path.join(tmp, 'nowhere'))).get('/api/globe')), [0, 0, 0])
  const odd = folder('one'), p = path.join(odd, 'projects/-x')
  fs.mkdirSync(p); fs.writeFileSync(path.join(p, 'a.jsonl'), 'not json\n{"type":"summary","summary":"x"}\n'); fs.writeFileSync(path.join(p, 'b.jsonl'), '')
  assert.deepEqual(kinds(await (await serve(odd)).get('/api/globe')), [1, 1, 0])
})
test('says who started what, and finds the instruction files', async () => {
  const dir = folder('empty'), home = path.join(tmp, 'work'), cwd = path.join(home, 'app')
  fs.mkdirSync(path.join(cwd, '.claude/agents'), { recursive: true })
  fs.writeFileSync(path.join(cwd, 'CLAUDE.md'), '# App rules'); fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# My rules'); fs.writeFileSync(path.join(cwd, '.claude/agents/rev.md'), '---\nname: reviewer\n---\nReview it')
  fs.writeFileSync(path.join(tmp, 'secret.txt'), 'nope'); try { fs.symlinkSync(path.join(tmp, 'secret.txt'), path.join(cwd, 'CLAUDE.local.md')) } catch (e) { if (process.platform !== 'win32') throw e } // Windows may not allow links
  const s1 = maker(dir)({ folder: cwd, title: 'T', ago: 60_000, turns: [['Build it', 'ok']], subs: [{ name: 'Outer', type: 'reviewer', brief: 'outer brief', said: 'fine' }] })
  // a subagent started by a subagent
  const subs = path.join(s1.file.replace('.jsonl', ''), 'subagents'), outer = fs.readdirSync(subs).find((f) => f.endsWith('.jsonl')), inner = 'toolu_inner'
  fs.appendFileSync(path.join(subs, outer), JSON.stringify({ type: 'assistant', isSidechain: true, timestamp: new Date().toISOString(), message: { content: [{ type: 'tool_use', id: inner, name: 'Agent', input: {} }], stop_reason: 'tool_use' } }) + '\n')
  fs.writeFileSync(path.join(subs, 'agent-inner.jsonl'), JSON.stringify({ type: 'user', isSidechain: true, timestamp: new Date().toISOString(), message: { role: 'user', content: 'inner brief' } }) + '\n')
  fs.writeFileSync(path.join(subs, 'agent-inner.meta.json'), JSON.stringify({ description: 'Inner', agentType: 'Explore', toolUseId: inner, spawnDepth: 2 }))
  maker(dir)({ folder: cwd, title: 'Script', ago: 90_000, turns: [['Run nightly', 'ok']], entry: 'sdk-cli' })
  const s = await serve(dir), g = await s.get('/api/globe'), by = (n) => g.nodes.find((x) => x.name === n), detail = (n) => s.get('/api/detail?id=' + encodeURIComponent(by(n).id))
  assert.equal(by('Inner').parent, by('Outer').id)
  assert.equal(by('Outer').parent, by('T').id)
  const t = await detail('T')
  assert.equal(t.by, 'you'); assert.equal(t.prompt, 'Build it')
  assert.deepEqual(t.files.map((f) => f.text), ['# App rules', '# My rules']) // and not the link to a .txt
  assert.equal((await detail('Script')).by, 'program')
  const o = await detail('Outer')
  assert.equal(o.prompt, 'outer brief'); assert.match(o.files[0].text, /Review it/)
  assert.equal((await s.raw('/api/detail?id=../../etc/passwd')).status, 404)
})
test('only its own page may read it', async () => {
  const s = await serve(folder('one')), ok = `127.0.0.1:${s.port}`
  const code = async (h, m) => (await s.raw('/api/globe', h, m)).status
  assert.equal(await code({ host: ok }), 200)
  assert.equal(await code({ host: 'evil.example' }), 403)
  assert.equal(await code({ host: ok, origin: 'https://evil.example' }), 403)
  assert.equal(await code({ host: ok, origin: 'null' }), 403)
  assert.equal(await code({ host: ok, origin: 'http://127.0.0.1:3000' }), 403)
  assert.equal(await code({ host: ok, 'sec-fetch-site': 'cross-site' }), 403)
  assert.equal(await code({ host: ok, 'sec-fetch-site': 'same-site' }), 403)
  assert.equal(await code({ host: ok }, 'POST'), 405)
  for (const u of ['/../lib/chats.mjs', '/%2e%2e/README.md', '/lib/chats.mjs', '/three/../../package.json']) assert.equal((await s.raw(u)).status, 404, u)
  const lan = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address
  if (lan) await assert.rejects(new Promise((yes, no) => http.get({ host: lan, port: s.port, timeout: 1500 }, yes).on('error', no).on('timeout', () => no(new Error('timeout')))))
})
test('keys and passwords are masked everywhere', async () => {
  const s = await serve(folder('secrets')), g = await s.get('/api/globe'), feed = await s.get('/api/feed')
  let all = JSON.stringify([g, feed])
  for (const n of g.nodes) if (n.kind !== 'you') all += (await s.raw('/api/detail?id=' + encodeURIComponent(n.id))).body
  for (const e of feed.events) all += (await s.raw('/api/event?id=' + e.id)).body
  assert.ok(all.includes(SECRETS.person)) // ordinary text is there
  for (const k of ['anthropic', 'github', 'aws', 'password', 'envToken', 'card', 'url']) assert.ok(!all.includes(SECRETS[k]), k)
})
test('masking leaves ordinary text alone', () => {
  const m = makeMask(['Acme'])
  for (const t of ['Fix the token counter in app.js', 'Read src/components/PasswordField.tsx', 'It took 12345 ms on 2026-01-02', 'b7c1e5a2-0f3d-4a55-9e0a-1c2d3e4f5a6b']) assert.equal(m(t), t)
  assert.equal(m('The acme deal'), 'The [hidden project] deal')
  for (const long of ['aB3'.repeat(1e6), 'token'.repeat(1e5), 'a.'.repeat(1e6), 'x-'.repeat(1e6)]) { const t = Date.now(); m(long); assert.ok(Date.now() - t < 1000, 'slow on ' + long.slice(0, 5)) }
  assert.equal(m('SECRET_KEY="two words"'), 'SECRET_KEY=[hidden]')
})
test('hidden projects are gone, by name, by path and from the config file', async () => {
  for (const hide of ['api-server', '~/none', '/home/zquack/code/api-server/']) {
    const g = await (await serve(folder('five'), '--hide', hide)).get('/api/globe'), s = JSON.stringify(g)
    assert.equal(s.includes('api-server'), hide === '~/none', hide)
  }
  const dir = folder('five')
  fs.writeFileSync(path.join(dir, 'swarm-viewer.json'), JSON.stringify({ hide: ['/home/zquack/code'] }))
  assert.deepEqual(kinds(await (await serve(dir)).get('/api/globe')), [0, 0, 0])
  fs.writeFileSync(path.join(dir, 'swarm-viewer.json'), '{ "hide": ["a" ')
  await assert.rejects(serve(dir), /isn't valid JSON/) // a broken list must not show what it was meant to hide
})
test('the anonymous copy has no names, text, dates or real ids', async () => {
  const dir = folder('secrets'), s = await serve(dir), real = await s.get('/api/globe')
  const live = new Promise((ok) => http.get({ host: '127.0.0.1', port: s.port, path: '/api/live?anon=1' }, (r) => { let b = ''; r.on('data', (d) => { b += d; if (b.includes('"kind":"reply"')) { r.destroy(); ok(b) } }) }))
  const g = await s.get('/api/globe?anon=1'), feed = await s.get('/api/feed?anon=1')
  await new Promise((r) => setTimeout(r, 300))
  const file = path.join(dir, 'projects', fs.readdirSync(path.join(dir, 'projects'))[0]), chat = path.join(file, fs.readdirSync(file).find((f) => f.endsWith('.jsonl')))
  const said = (type, content) => JSON.stringify({ type, uuid: Math.random() + '', timestamp: new Date().toISOString(), entrypoint: 'cli', message: { role: type, content, stop_reason: 'end_turn' } }) + '\n'
  fs.appendFileSync(chat, said('user', `hello ${SECRETS.person}`) + said('assistant', [{ type: 'text', text: SECRETS.client }]))
  const all = JSON.stringify([g, feed]) + await live
  assert.equal(g.nodes.length, real.nodes.length)
  assert.deepEqual(kinds(g), kinds(real))
  for (const bad of [...Object.values(SECRETS), 'Quackenbush', 'Globotron', 'open-notes', 'zquack', '-home-', 'Explore', 'haiku', 'sonnet', 'main.js', 'title', 'step"']) assert.ok(!all.toLowerCase().includes(bad.toLowerCase()), bad)
  for (const n of real.nodes) if (n.id !== 'you') assert.ok(!all.includes(n.id.slice(2, 12)), 'real id')
  assert.doesNotMatch(all, /\d{4}-\d\d-\d\d|1[789]\d{11}/) // no dates or clock times
  for (const u of ['/api/detail?anon=1&id=' + real.nodes[1].id, '/api/event?anon=1&id=x']) assert.equal((await s.raw(u)).status, 404)
  // the same made-up names next time
  const again = await (await serve(dir, '--anonymous')).get('/api/globe'), names = (x) => x.nodes.filter((n) => n.kind === 'project').map((n) => n.name)
  assert.equal(again.anon, true)
  assert.deepEqual(names(again), names(g))
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'swarm-viewer.names.json')).mode & 0o777, 0o600)
})
test('new activity arrives live, and a question is marked until it is answered', async () => {
  const dir = folder('one'), s = await serve(dir), p = path.join(dir, 'projects'), d = path.join(p, fs.readdirSync(p)[0]), chat = path.join(d, fs.readdirSync(d)[0])
  let got = ''
  http.get({ host: '127.0.0.1', port: s.port, path: '/api/live' }, (r) => r.on('data', (x) => { got += x }))
  const add = (type, content) => fs.appendFileSync(chat, JSON.stringify({ type, uuid: Math.random() + '', timestamp: new Date().toISOString(), message: { role: type, content, stop_reason: 'tool_use' } }) + '\n')
  const until = async (t) => { for (let i = 0; i < 60; i++) { if (got.includes(t)) return; await new Promise((r) => setTimeout(r, 50)) } assert.fail('never saw ' + t) }
  await new Promise((r) => setTimeout(r, 200))
  add('assistant', [{ type: 'tool_use', id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: 'Red or blue?', options: [{ label: 'Red' }] }] } }])
  await until('Red or blue?'); assert.equal((await s.get('/api/feed')).waiting.length, 1)
  got = ''
  add('user', [{ type: 'tool_result', tool_use_id: 'q1', content: 'Red' }])
  await until('"waiting":[]')
})
test('Windows paths are understood', { skip: process.platform === 'win32' }, () => { // the real code, with Node's Windows path rules swapped in
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./windows.mjs', import.meta.url))], { encoding: 'utf8', env: { ...process.env, HOME: 'C:\\Users\\Zed' } })
  assert.equal(r.status, 0, r.stderr)
})
test('the demo opens no chats', async () => {
  const s = await serve(folder('secrets'), '--demo')
  assert.match((await s.raw('/')).body, /METR/)
  for (const u of ['/api/globe', '/api/feed', '/api/live', '/share']) assert.equal((await s.raw(u)).status, 404)
})
test('no code can reach the internet', () => {
  const root = path.dirname(APP), code = ['swarm-viewer.mjs', ...['lib', 'web', 'demo'].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => /\.m?js$/.test(f)).map((f) => path.join(d, f)))]
  for (const f of code) {
    const t = fs.readFileSync(path.join(root, f), 'utf8')
    assert.doesNotMatch(t, /https\.|XMLHttpRequest|WebSocket|sendBeacon|node:(net|tls|dgram|https)/, f)
    for (const m of t.matchAll(/\bfetch\(([^)]*)/g)) assert.match(m[1], /^(p|URL_ )/, f) // the page's own API, and the check for a copy that's already running
  }
})
