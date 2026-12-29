#!/usr/bin/env node
// Swarm Viewer: every Claude Code project, session and subagent on one live globe.
// Runs on this computer only, reads your chat files, and never sends anything anywhere.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { makeMask } from './lib/mask.mjs'
import { Chats } from './lib/chats.mjs'
import { Feed } from './lib/feed.mjs'
import { Anon } from './lib/anon.mjs'

const HELP = `Swarm Viewer: your Claude Code projects, sessions and subagents on one live globe.

  node swarm-viewer.mjs [options]

  --demo            a globe of a public report by METR; opens none of your chats
  --hide <project>  leave a project out, by folder name or path (repeat for more)
  --anonymous       only the anonymous view: no names, text or files at all
  --days <n>        how far back to look (default 30)
  --port <n>        default 4816
  --dir <folder>    your Claude folder (default $CLAUDE_CONFIG_DIR, then ~/.claude)
  --no-open         don't open the browser

To hide projects every time, put this in ~/.claude/swarm-viewer.json:
  { "hide": ["my-project", "~/work/client"] }
`
let args
try {
  args = parseArgs({ options: { demo: { type: 'boolean' }, hide: { type: 'string', multiple: true }, anonymous: { type: 'boolean' }, days: { type: 'string' }, port: { type: 'string' }, dir: { type: 'string' }, 'no-open': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }).values
} catch (e) { stop(e.message + '\n\n' + HELP) }
if (args.help) { console.log(HELP); process.exit(0) }
function stop(why) { console.error(why); process.exit(1) }
function whole(v, name, min, max, normal) { if (v === undefined) return normal; const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) stop(`--${name} must be a whole number from ${min} to ${max}`); return n }

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DEMO = !!args.demo
const PORT = whole(args.port, 'port', 1024, 65535, 4816)
const DAYS = whole(args.days, 'days', 1, 3650, 30)
const DIR = path.resolve(args.dir || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'))
const URL_ = `http://127.0.0.1:${PORT}`
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a)

// ---- your chats. The demo never gets here.
let chats, feed, anon, config = {}
if (!DEMO) {
  const file = path.join(DIR, 'swarm-viewer.json')
  if (fs.existsSync(file)) {
    try { config = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { stop(`${file} isn't valid JSON, so nothing was opened: ${e.message}`) } // a broken hide list must not show hidden projects
    if (config.hide !== undefined && !(Array.isArray(config.hide) && config.hide.every((h) => typeof h === 'string' && h.trim()))) stop(`"hide" in ${file} must be a list of project names or paths`)
  }
  const hide = [...(config.hide || []), ...(args.hide || [])].map((h) => h.trim().replace(/(?<=.)[\\/]+$/, ''))
  if (hide.some((h) => !h)) stop('--hide needs a project name or path')
  const mask = makeMask(hide.map((h) => path.basename(h)))
  chats = new Chats({ dir: DIR, days: DAYS, hide, lead: config.lead ? String(config.lead) : null, mask, log })
  feed = new Feed({ chats, mask, log })
  anon = new Anon({ dir: DIR, log })
}

const FILES = {}
const page = (url, file, type) => { FILES[url] = [path.join(HERE, file), type] }
for (const f of ['three.module.js', 'three.core.js', 'OrbitControls.js']) page('/three/' + f, 'web/three/' + f, 'text/javascript')
page('/three/LICENSE.txt', 'web/three/LICENSE.txt', 'text/plain')
if (DEMO) { page('/', 'demo/index.html', 'text/html'); page('/style.css', 'demo/style.css', 'text/css'); for (const f of ['app.js', 'incidents.js']) page('/' + f, 'demo/' + f, 'text/javascript') } else {
  page('/', 'web/index.html', 'text/html'); page('/share', 'web/index.html', 'text/html'); page('/style.css', 'web/style.css', 'text/css')
  for (const f of ['globe.js', 'layout.js', 'panel.js', 'live.js', 'share.js', 'skin.js']) page('/' + f, 'web/' + f, 'text/javascript')
}
const PAGES = new Set(['/', '/share'])
const HEAD = {
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}
const OWN = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`])
function allowed(req, url) {
  if (!OWN.has(req.headers.host)) return false // another host name means a website is trying to reach this
  const origin = req.headers.origin
  if (origin !== undefined && origin !== `http://${req.headers.host}`) return false
  const site = req.headers['sec-fetch-site'] // browsers say where a request came from
  return !site || site === 'same-origin' || site === 'none' || (PAGES.has(url.pathname) && req.headers['sec-fetch-dest'] === 'document')
}

const server = http.createServer((req, res) => {
  const send = (code, type, body) => { res.writeHead(code, { ...HEAD, 'content-type': type + '; charset=utf-8' }); res.end(body) }
  const json = (x) => (x ? send(200, 'application/json', JSON.stringify(x)) : send(404, 'application/json', '{}'))
  try {
    const url = new URL(req.url, URL_)
    if (!allowed(req, url)) return send(403, 'text/plain', 'Only this computer’s own Swarm Viewer page can read this.')
    if (req.method !== 'GET') return send(405, 'text/plain', 'Read only')
    if (url.pathname === '/api/about') return json({ app: 'swarm-viewer', mode: DEMO ? 'demo' : args.anonymous ? 'anonymous' : 'live' })
    if (url.pathname.startsWith('/api/') && !DEMO) {
      const hidden = args.anonymous || url.searchParams.get('anon') === '1', id = url.searchParams.get('id')
      if (url.pathname === '/api/globe') { const g = chats.snapshot(); return json(hidden ? { ...anon.globe(g, feed.links()), locked: !!args.anonymous } : { ...g, links: feed.links() }) }
      if (url.pathname === '/api/feed') return json(hidden ? anon.feed(feed.lastHour()) : feed.lastHour())
      if (url.pathname === '/api/live') { res.writeHead(200, { ...HEAD, 'content-type': 'text/event-stream' }); return feed.subscribe(res, hidden ? (t, d) => anon.live(t, d) : null) }
      if (hidden) return json(null) // no text, files or details in the anonymous view
      if (url.pathname === '/api/detail') return json(chats.detail(id))
      if (url.pathname === '/api/event') { const text = feed.texts.get(id); return json(text === undefined ? null : { text }) }
    }
    if (args.anonymous && !DEMO && url.pathname === '/') { res.writeHead(302, { ...HEAD, location: '/share' }); return res.end() }
    const f = FILES[url.pathname]
    f ? send(200, f[1], fs.readFileSync(f[0])) : send(404, 'text/plain', 'Not found')
  } catch (e) {
    log('error:', e.code || e.name, String(e.stack || '').split('\n')[1]?.trim() || '')
    if (!res.headersSent) send(500, 'text/plain', 'Something went wrong. The terminal has the details.')
  }
})
function open() {
  if (args['no-open']) return
  const [cmd, list] = process.platform === 'darwin' ? ['open', [URL_]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', URL_]] : ['xdg-open', [URL_]]
  const failed = () => console.log(`The browser didn't open by itself. Open ${URL_}`)
  spawn(cmd, list, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', failed).on('exit', (code) => { if (code) failed() }).unref()
}
server.on('error', async (e) => {
  if (e.code === 'EACCES') stop(`This computer doesn't allow port ${PORT}. Try --port ${PORT + 1000 > 65535 ? 4816 : PORT + 1000}`) // Windows reserves some ranges
  if (e.code !== 'EADDRINUSE') stop(e.message)
  let other = null
  try { other = await (await fetch(URL_ + '/api/about', { signal: AbortSignal.timeout(2000) })).json() } catch {}
  const mode = DEMO ? 'demo' : args.anonymous ? 'anonymous' : 'live'
  if (other?.app !== 'swarm-viewer') stop(`Port ${PORT} is used by another program. Try --port ${PORT + 1}`)
  if (other.mode !== mode || args.hide || args.days || args.dir) stop(`Swarm Viewer is already running at ${URL_} with other options. Stop it first, or add --port ${PORT + 1}`)
  console.log(`Swarm Viewer is already running: ${URL_}`)
  open()
})
server.listen(PORT, '127.0.0.1', () => {
  if (!DEMO) feed.start()
  console.log(`Swarm Viewer: ${URL_}${DEMO ? ' (demo)' : ''}\nPress Ctrl+C to stop.`)
  open()
})
