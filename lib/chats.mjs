// Reads Claude Code's own chat files. Never writes to them.
//   <claude folder>/projects/<project>/<session>.jsonl                      one session
//   <claude folder>/projects/<project>/<session>/subagents/agent-*.jsonl    the subagents it started
//   <claude folder>/projects/<project>/agent-*.jsonl                        the same, in older versions
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const HOME = os.homedir()
// Windows ignores case in paths, and the drive letter comes as both C: and c:
const fold = (p) => (path.sep === '\\' ? p.toLowerCase() : p)
const DAY = 24 * 3600_000
const ACTIVE = 5 * 60_000
const MAX_SESSIONS = 400, MAX_HELPERS = 2500 // the newest ones; the page says when some are left out
const LOCAL_COMMANDS = new Set(['/clear', '/model', '/compact', '/config', '/help', '/exit', '/quit', '/login', '/logout', '/resume', '/cost', '/usage', '/status', '/mcp', '/permissions', '/context', '/effort', '/fast', '/hooks', '/memory', '/plugin', '/doctor', '/theme', '/vim', '/export', '/rename', '/agents', '/tasks'])
// Text stored like something you typed, but written by Claude Code or a tool.
const NOT_TYPED = ['<task-notification', '<agent-message', '<teammate-message', '<local-command', '<bash-', '<system-reminder', '[Request interrupted', '[Image: ', '[SYSTEM NOTIFICATION', 'Caveat: The messages below', 'This session is being continued', 'Base directory for this skill', 'Another Claude session sent a message', 'Stop hook feedback']
const MESSAGE = /^\[Message from [^\]]{0,160}?\(([0-9a-f]{8})\), another agent[^\]]*\]\s*/

export const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : '')
const parse = (l) => { try { return JSON.parse(l) } catch { return null } }
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim()

/** What a person, a program or another session put into a session, or null. */
export function incoming(o) {
  if (o.isSidechain || o.isMeta || o.isCompactSummary) return null
  let raw
  if (o.type === 'user') {
    const c = o.message?.content
    if (Array.isArray(c) && c.some((b) => b?.type === 'tool_result')) {
      const a = o.toolUseResult?.answers
      if (a && typeof a === 'object' && Object.keys(a).length) return { how: 'answered', text: Object.entries(a).map(([q, v]) => `**${q}**\n\n${v}`).join('\n\n') }
      return null
    }
    if (o.promptSource === 'system' || (o.origin?.kind && o.origin.kind !== 'human')) return null
    raw = textOf(c)
  } else if (o.type === 'attachment' && o.attachment?.type === 'queued_command') { // typed while Claude was busy
    if (o.attachment.origin?.kind && o.attachment.origin.kind !== 'human') return null
    raw = textOf(o.attachment.prompt)
  } else return null
  const text = raw.replace(/<(system-reminder|ide_\w+|[a-z]+-origin|voice-mode)\b[\s\S]*?<\/\1>/g, '').trim()
  if (!text) return null
  const m = MESSAGE.exec(text)
  if (m) return { from: m[1], text: text.slice(m[0].length) }
  if (/^<command-(name|message)>/.test(text)) {
    const name = /<command-name>([^<]*)/.exec(text)?.[1].trim() || '', args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1].trim() || ''
    return name && !LOCAL_COMMANDS.has(name) ? { how: 'typed', text: `${name} ${args}`.trim() } : null
  }
  if (NOT_TYPED.some((p) => text.startsWith(p))) return null
  return { how: String(o.entrypoint || '').startsWith('sdk') ? 'program' : 'typed', text }
}

function part(file, start, len) {
  const fd = fs.openSync(file, 'r')
  try { const b = Buffer.alloc(len); return b.toString('utf8', 0, fs.readSync(fd, b, 0, len, start)) } finally { fs.closeSync(fd) }
}
// whole lines from the start of a file; reads more until found() is happy
function headOf(file, size, found) {
  for (let len = 64 << 10; ; len *= 4) {
    const all = len >= size, lines = part(file, 0, Math.min(len, size)).split('\n')
    if (!all) lines.pop()
    const rows = lines.map(parse).filter(Boolean)
    if (all || len >= 4 << 20 || found(rows)) return rows
  }
}
function tailOf(file, size, found) {
  for (let len = 128 << 10; ; len *= 4) {
    const all = len >= size, lines = part(file, Math.max(0, size - len), Math.min(len, size)).split('\n')
    if (!all) lines.shift()
    const rows = lines.map(parse).filter(Boolean).reverse() // newest first
    if (all || len >= 8 << 20 || found(rows)) return rows
  }
}

/** One plain line for the last tool used. */
function stepOf(b) {
  const i = b?.input || {}, name = String(b?.name || '').replace(/^mcp__/, '').replace(/_+/g, ' ')
  const known = { Bash: ['Ran a command', i.description], Read: ['Read', i.file_path && path.basename(i.file_path)], Edit: ['Edited', i.file_path && path.basename(i.file_path)], Write: ['Wrote', i.file_path && path.basename(i.file_path)], Agent: ['Started a subagent', i.description], Task: ['Started a subagent', i.description], WebSearch: ['Searched the web', i.query], WebFetch: ['Read a web page', null], Skill: ['Used a skill', i.skill], Grep: ['Searched files', i.pattern], Glob: ['Looked for files', i.pattern], AskUserQuestion: ['Asked you a question', null], ExitPlanMode: ['Asked you to approve a plan', null] }[b?.name] || [`Used ${name}`, null]
  return { did: known[0], detail: known[1] ? flat(known[1]).slice(0, 140) : null }
}

export class Chats {
  constructor({ dir, days, hide, lead, mask, log }) {
    Object.assign(this, { dir, root: path.join(dir, 'projects'), days, hide, lead, mask, log, heads: new Map(), tails: new Map(), helpers: new Map(), nested: new Map(), stepCount: new Map(), nodes: new Map(), projects: new Map() })
  }

  // ---- hiding projects: checked on the folder's name and on the real path inside the chats
  hiddenProject(key, cwd) {
    const code = (p) => p.replace(/[^A-Za-z0-9]/g, '-').toLowerCase()
    const k = key.toLowerCase()
    return this.hide.some((h) => {
      const full = path.isAbsolute(h) || h.startsWith('~') ? path.resolve(h.replace(/^~(?=$|\/|\\)/, () => HOME)) : null
      if (full) return k === code(full) || k.startsWith(code(full) + '-') || (!!cwd && (cwd.toLowerCase() === full.toLowerCase() || cwd.toLowerCase().startsWith(full.toLowerCase() + path.sep)))
      const name = h.toLowerCase()
      return k === code(name) || k.endsWith('-' + code(name)) || (!!cwd && cwd.toLowerCase().split(/[\\/]/).includes(name))
    })
  }

  /** Every session file in the time window, newest first. */
  list() {
    const since = Date.now() - this.days * DAY, out = []
    let dirs = []
    try { dirs = fs.readdirSync(this.root, { withFileTypes: true }).filter((d) => d.isDirectory()) } catch {}
    for (const d of dirs) {
      if (this.hiddenProject(d.name)) continue
      const dir = path.join(this.root, d.name)
      let files = []
      try { files = fs.readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith('.jsonl')) } catch { continue }
      const old = files.filter((f) => f.name.startsWith('agent-')).map((f) => path.join(dir, f.name))
      for (const f of files) {
        if (f.name.startsWith('agent-')) continue
        const file = path.join(dir, f.name)
        let st
        try { st = fs.statSync(file) } catch { continue }
        const cid = f.name.slice(0, -6)
        if (st.mtimeMs >= since && st.size) out.push({ id: 's:' + cid, cid, key: d.name, file, size: st.size, mtime: st.mtimeMs, helpersDir: path.join(dir, cid, 'subagents'), old })
      }
    }
    return out.sort((a, b) => b.mtime - a.mtime)
  }

  /** How a session began. Read once. */
  head(s) {
    const was = this.heads.get(s.file)
    if (was && (was.prompt || s.size > 4 << 20 || was.size === s.size)) return was
    const rows = headOf(s.file, s.size, (r) => r.some((o) => o.cwd) && r.some((o) => incoming(o)))
    const first = rows.find((o) => (o.type === 'user' || o.type === 'assistant') && o.timestamp), said = rows.map((o) => [incoming(o), o]).find(([i]) => i)
    const h = {
      size: s.size, cwd: rows.find((o) => o.cwd)?.cwd || null, started: first ? Date.parse(first.timestamp) : null, entry: rows.find((o) => o.entrypoint)?.entrypoint || null,
      prompt: said ? said[0].text : null, from: said?.[0].from || null, title: this.titleIn(rows),
    }
    this.heads.set(s.file, h)
    return h
  }
  titleIn(rows) {
    const pick = (type, field) => rows.find((o) => o.type === type && o[field])?.[field]
    return pick('custom-title', 'customTitle') || pick('ai-title', 'aiTitle') || pick('summary', 'summary') || null
  }

  /** What a session or subagent did last. Read again only when its file changes. */
  tail(file, size) {
    const was = this.tails.get(file)
    if (was?.size === size) return was
    const rows = tailOf(file, size, (r) => r.some((o) => o.type === 'assistant'))
    const turn = rows.find((o) => (o.type === 'user' || o.type === 'assistant') && o.timestamp), ai = rows.find((o) => o.type === 'assistant')
    const uses = rows.find((o) => o.type === 'assistant' && Array.isArray(o.message?.content) && o.message.content.some((b) => b.type === 'tool_use'))
    const said = rows.find((o) => o.type === 'assistant' && textOf(o.message?.content).trim())
    const t = {
      size, at: turn ? Date.parse(turn.timestamp) : null, done: turn?.type === 'assistant' && turn.message?.stop_reason !== 'tool_use' && !!turn.message?.stop_reason,
      step: uses ? stepOf(uses.message.content.findLast((b) => b.type === 'tool_use')) : null, said: said ? textOf(said.message.content).trim() : null, title: this.titleIn(rows), model: ai?.message?.model || null,
    }
    this.tails.set(file, t)
    return t
  }

  helperFiles(s) {
    let list = []
    try { list = fs.readdirSync(s.helpersDir, { recursive: true }).map(String).filter((f) => /(^|[\\/])agent-[^\\/]+\.jsonl$/.test(f)).map((f) => path.join(s.helpersDir, f)) } catch {}
    for (const f of s.old) { // older versions keep subagents beside the session and name it inside
      if (!this.nested.has(f)) { try { this.nested.set(f, parse(part(f, 0, 256 << 10).split('\n')[0])?.sessionId || null) } catch { this.nested.set(f, null) } }
      if (this.nested.get(f) === s.cid) list.push(f)
    }
    return list
  }
  helper(s, file) {
    const metaFile = file.replace(/\.jsonl$/, '.meta.json')
    let st, ms = 0
    try { st = fs.statSync(file) } catch { return null }
    try { ms = fs.statSync(metaFile).mtimeMs } catch {}
    let h = this.helpers.get(file)
    if (h && h.size === st.size && h.ms === ms) return h
    let meta = {}
    if (ms) { try { meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) } catch {} }
    if (!h?.brief) {
      const first = st.size ? headOf(file, st.size, (r) => r.length > 0)[0] : null
      h = { file, id: 'h:' + s.cid.slice(0, 8) + ':' + path.basename(file, '.jsonl').slice(6), session: s, started: Date.parse(first?.timestamp || '') || st.birthtimeMs || st.mtimeMs, brief: first ? textOf(first.message?.content).trim() : '' }
    }
    const t = st.size ? this.tail(file, st.size) : {}
    Object.assign(h, { size: st.size, ms, name: meta.description || flat(h.brief).slice(0, 60) || 'Subagent', type: meta.agentType || null, model: meta.model || t.model || null, use: meta.toolUseId || null, depth: meta.spawnDepth || 0, at: t.at || st.mtimeMs, done: meta.finished ?? !!t.done, step: t.step || null, said: t.said || null })
    this.helpers.set(file, h)
    return h
  }
  // A subagent can start its own subagents. The file that holds the call is the one that started it.
  starter(h, all) {
    if (!h.use || !all.some((x) => x !== h)) return h.session.id
    if (h.starter) return h.starter
    if (h.depth === 1) return (h.starter = h.session.id)
    for (const x of all) {
      if (x === h || x.started > h.started || x.size > 50 << 20) continue
      try { if (fs.readFileSync(x.file).includes(`"id":"${h.use}"`)) return (h.starter = x.id) } catch {}
    }
    return h.session.id
  }

  /** How many tools a session has used, counted from its newest 16 MB. Only for small globes, where each one is drawn. */
  steps(s) {
    const was = this.stepCount.get(s.file)
    if (was?.size === s.size) return was.n
    const len = Math.min(s.size, 16 << 20), text = part(s.file, s.size - len, len)
    let n = 0
    for (const l of text.split('\n')) if (l.includes('"type":"tool_use"') && l.includes('"assistant"')) { const o = parse(l); if (o?.type === 'assistant' && !o.isSidechain && Array.isArray(o.message?.content)) n += o.message.content.filter((b) => b.type === 'tool_use').length }
    this.stepCount.set(s.file, { size: s.size, n })
    return n
  }

  projectName(key, cwd) {
    const base = cwd ? path.basename(cwd) || cwd : key.split('-').filter(Boolean).at(-1) || key
    return cwd && fold(cwd) === fold(HOME) ? 'Home folder' : base
  }

  /** The whole globe. */
  snapshot() {
    if (this.last && Date.now() - this.last.taken < 1500) return this.last
    const now = Date.now(), projects = new Map(), nodes = [], byShort = new Map(), blocked = new Set()
    const all = this.list(), sessions = []
    let left = 0
    this.nodes = new Map()
    const m = this.mask
    for (const s of all) {
      const h = this.head(s)
      if (!h.started) continue // no conversation in it
      if (blocked.has(s.key) || this.hiddenProject(s.key, h.cwd)) { blocked.add(s.key); continue }
      if (sessions.length >= MAX_SESSIONS) { left++; continue }
      sessions.push(s)
      if (!projects.has(s.key)) projects.set(s.key, { id: 'p:' + s.key, key: s.key, cwd: h.cwd, sessions: [], helpers: 0 })
      projects.get(s.key).sessions.push(s)
    }
    const helpers = [], small = sessions.length <= 12
    let cut = 0
    for (const s of sessions) {
      if (blocked.has(s.key)) continue
      const own = this.helperFiles(s).map((f) => this.helper(s, f)).filter((h) => h?.size)
      for (const h of own) h.parent = this.starter(h, own)
      helpers.push(...own)
    }
    helpers.sort((a, b) => b.at - a.at)
    cut = Math.max(0, helpers.length - MAX_HELPERS)
    const kept = helpers.slice(0, MAX_HELPERS), ids = new Set(kept.map((h) => h.id)), count = new Map()
    for (const h of kept) { if (h.parent.startsWith('h:') && !ids.has(h.parent)) h.parent = h.session.id; count.set(h.session.id, (count.get(h.session.id) || 0) + 1); projects.get(h.session.key).helpers++ }

    nodes.push({ id: 'you', kind: 'you', name: 'You', parent: null })
    const order = [...projects.values()].filter((p) => !blocked.has(p.key)).sort((a, b) => b.sessions.length + b.helpers - a.sessions.length - a.helpers || (a.key < b.key ? -1 : 1))
    const names = new Map()
    for (const p of order) { p.name = this.projectName(p.key, p.cwd); names.set(p.name, (names.get(p.name) || 0) + 1) }
    for (const p of order) {
      if (names.get(p.name) > 1 && p.cwd) p.name = path.join(path.basename(path.dirname(p.cwd)), p.name) // two folders with one name
      this.nodes.set(p.id, { project: p })
      nodes.push({ id: p.id, kind: 'project', parent: 'you', name: m(p.name) })
    }
    for (const p of order) for (const s of p.sessions) {
      const h = this.head(s), t = this.tail(s.file, s.size), lead = !!this.lead && s.cid.startsWith(this.lead)
      byShort.set(s.cid.slice(0, 8), s.id)
      this.nodes.set(s.id, { session: s, head: h, tail: t })
      const at = t.at || s.mtime, busyHelper = kept.some((x) => x.session === s && !x.done && now - x.at < ACTIVE)
      nodes.push({
        id: s.id, kind: lead ? 'lead' : 'session', parent: lead ? 'you' : p.id, project: p.id, name: m(flat(t.title || h.title || h.prompt || 'Untitled session')).slice(0, 80), at, started: h.started,
        steps: small ? this.steps(s) : null, working: busyHelper || (!t.done && now - at < ACTIVE), step: t.step && { did: m(t.step.did), detail: t.step.detail && m(t.step.detail) },
      })
    }
    for (const h of kept.sort((a, b) => a.started - b.started)) {
      this.nodes.set(h.id, { helper: h })
      nodes.push({ id: h.id, kind: 'helper', parent: h.parent, session: h.session.id, name: m(h.name).slice(0, 80), at: h.at, started: h.started, working: !h.done && now - h.at < ACTIVE, type: h.type && m(h.type), step: h.step && { did: m(h.step.did), detail: h.step.detail && m(h.step.detail) } })
    }
    this.byShort = byShort
    this.sessions = sessions.filter((s) => !blocked.has(s.key))
    return (this.last = { taken: Date.now(), days: this.days, left: { sessions: left, helpers: cut }, nodes })
  }

  // ---- details for one click: only for things on the globe, looked up by id
  tidy(p) { return fold(p).startsWith(fold(HOME + path.sep)) ? '~' + p.slice(HOME.length) : p }
  file(p, note) {
    try {
      const real = fs.realpathSync(p)
      if (!real.endsWith('.md') || !fs.statSync(real).isFile()) return null
      return { path: this.mask(this.tidy(p)), note, changed: fs.statSync(real).mtimeMs, text: this.mask(fs.readFileSync(real, 'utf8')).slice(0, 200_000) }
    } catch { return null }
  }
  /** The CLAUDE.md files Claude Code loads for a folder: its own, the folders above it, then yours for every project. */
  instructions(cwd) {
    const out = []
    for (let d = cwd; d && path.isAbsolute(d) && fold(d) !== fold(HOME) && d !== path.dirname(d); d = path.dirname(d)) {
      for (const f of ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md']) out.push(this.file(path.join(d, f), d === cwd ? 'This project' : 'A folder above it'))
    }
    out.push(this.file(path.join(this.dir, 'CLAUDE.md'), 'Every project'))
    return out.filter(Boolean)
  }
  agentFile(type, cwd) {
    for (const [dir, note] of [[cwd && path.join(cwd, '.claude/agents'), 'This project'], [path.join(this.dir, 'agents'), 'Every project']]) {
      let list = []
      try { list = dir ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.md')) : [] } catch {}
      for (const f of list) {
        const file = path.join(dir, f)
        try { if (new RegExp(`^name:\\s*["']?${type.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']?\\s*$`, 'm').test(part(file, 0, 4096)) || path.basename(f, '.md') === type) return this.file(file, note) } catch {}
      }
    }
    return null
  }
  line(step) { return step && this.mask(step.did + (step.detail ? ': ' + step.detail : '')) }
  detail(id) {
    this.snapshot()
    const n = this.nodes.get(id), m = this.mask
    if (!n) return null
    if (n.project) return { path: n.project.cwd && m(this.tidy(n.project.cwd)), files: this.instructions(n.project.cwd) }
    if (n.session) {
      const by = n.head.from ? this.byShort.get(n.head.from) || 'other' : /^sdk/.test(n.head.entry || '') ? 'program' : 'you'
      return { by, prompt: n.head.prompt && m(n.head.prompt).slice(0, 4000), said: n.tail.said && m(n.tail.said).slice(0, 4000), model: n.tail.model, step: this.line(n.tail.step), path: n.head.cwd && m(this.tidy(n.head.cwd)), files: this.instructions(n.head.cwd) }
    }
    const h = n.helper, cwd = this.head(h.session).cwd
    const own = h.type ? this.agentFile(h.type, cwd) : null
    return { by: h.parent, prompt: m(h.brief).slice(0, 8000), said: h.said && m(h.said).slice(0, 4000), model: h.model, type: h.type && m(h.type), done: h.done, step: this.line(h.step), files: own ? [own] : [], none: !own }
  }
}
