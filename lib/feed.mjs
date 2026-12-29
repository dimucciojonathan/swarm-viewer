// Follows the chat files and turns new records into live events.
// An event exists only because a record in a chat file says so.
import fs from 'node:fs'
import { incoming, textOf } from './chats.mjs'

const DAY = 24 * 3600_000, HOUR = 3600_000
const CHUNK = 16 << 20
const LATE = 5 * 60_000 // anything older than this is history, not live
const KEEP = 2000

export class Feed {
  constructor({ chats, mask, log }) {
    Object.assign(this, { chats, mask, log, files: new Map(), helpers: new Map(), events: [], ticks: [], texts: new Map(), subs: new Set(), needs: new Map(), uuids: new Set(), n: 0, boot: Date.now().toString(36), ready: false })
  }

  emit(e, text, key) {
    if (e.t < Date.now() - DAY) return
    e.id = `${this.boot}-${++this.n}`
    e.title = e.title ? this.mask(e.title).replace(/\s+/g, ' ').slice(0, 120) : null
    this.texts.set(e.id, this.mask(text).slice(0, 20_000))
    if (e.kind === 'needs') this.needs.set(key, e)
    if (e.kind === 'you') for (const [k, n] of this.needs) if (n.from === e.to && n.t <= e.t) this.needs.delete(k)
    let i = this.events.length
    if (this.ready) while (i > 0 && this.events[i - 1].t > e.t) i-- // history that turns up late goes in its place
    this.events.splice(i, 0, e)
    if (this.events.length > KEEP) this.texts.delete(this.events.shift().id)
    if (this.ready && e.t > Date.now() - LATE) this.push('event', { ...e, waiting: this.waiting() })
  }
  waiting() { return [...new Set([...this.needs.values()].map((e) => e.from))] }
  tick(node, t) {
    this.ticks.push([t, node])
    if (this.ticks.length > 20_000) this.ticks.splice(0, 5000)
    if (this.ready && t > Date.now() - LATE) this.push('tick', { node, t })
  }
  push(type, data) { for (const s of this.subs) s.send(type, data) }

  record(o, src, st) {
    if (o.uuid) { // resumed and forked sessions repeat old records
      if (this.uuids.has(o.uuid)) return
      this.uuids.add(o.uuid)
      if (this.uuids.size > 200_000) this.uuids = new Set([...this.uuids].slice(100_000))
    }
    const t = Date.parse(o.timestamp || '') || Date.now()
    if (o.type === 'user' && Array.isArray(o.message?.content)) {
      let closed = false
      for (const b of o.message.content) if (b?.type === 'tool_result' && this.needs.delete(b.tool_use_id)) closed = true
      if (closed && this.ready) this.push('waiting', { waiting: this.waiting() })
    }
    const inc = incoming(o)
    if (inc) {
      const key = inc.text.replace(/\s+/g, ' ').slice(0, 2000) // the same prompt can be written twice: queued, then as a turn
      if (st.seen.has(key) && t - st.seen.get(key) < 600_000) return
      st.seen.set(key, t)
      st.asked = !inc.from
      if (!inc.from) this.emit({ kind: 'you', from: 'you', to: src.id, t, how: inc.how }, inc.text)
      else {
        const from = this.chats.byShort?.get(inc.from)
        if (from && from !== src.id) this.emit({ kind: 'message', from, to: src.id, t }, inc.text) // unknown senders are skipped, not named
      }
      return
    }
    if (o.type !== 'assistant' || o.isSidechain) return
    for (const b of Array.isArray(o.message?.content) ? o.message.content : []) {
      if (b.type === 'text' && b.text?.trim() && o.message.stop_reason === 'end_turn' && st.asked) this.emit({ kind: 'reply', from: src.id, to: 'you', t }, b.text)
      if (b.type !== 'tool_use') continue
      this.tick(src.id, t)
      const i = b.input || {}
      if (b.name === 'AskUserQuestion') this.emit({ kind: 'needs', from: src.id, to: 'you', t, title: i.questions?.[0]?.question || 'A question' }, (i.questions || []).map((q) => `**${q.question}**\n${(q.options || []).map((x) => `- ${x.label}`).join('\n')}`).join('\n\n'), b.id)
      if (b.name === 'ExitPlanMode') this.emit({ kind: 'needs', from: src.id, to: 'you', t, title: 'A plan to approve' }, i.plan || 'It wrote a plan and is waiting for your answer.', b.id)
    }
  }

  // Where the last day begins in a chat file: times only go up, so look by halves.
  dayStart(fd, size) {
    const since = Date.now() - DAY, buf = Buffer.alloc(1 << 20)
    let lo = 0, hi = size
    while (hi - lo > buf.length) {
      const mid = Math.floor((lo + hi) / 2), m = /"timestamp":"(\d{4}-[^"]+)"/.exec(buf.toString('latin1', 0, fs.readSync(fd, buf, 0, buf.length, mid)))
      if (m && Date.parse(m[1]) < since) lo = mid
      else hi = mid
    }
    return Math.max(0, lo - buf.length)
  }

  readNew(src) {
    let st = this.files.get(src.file), size
    try { size = fs.statSync(src.file).size } catch { return }
    if (st && size === st.offset) return
    const fd = fs.openSync(src.file, 'r')
    try {
      if (!st) { const offset = this.dayStart(fd, size); this.files.set(src.file, (st = { offset, cut: offset > 0, seen: new Map(), asked: true })) }
      if (size < st.offset) st.offset = size // the file was rewritten: carry on from its end
      let want = CHUNK
      while (st.offset < size) {
        const buf = Buffer.alloc(Math.min(want, size - st.offset)), got = fs.readSync(fd, buf, 0, buf.length, st.offset), end = buf.lastIndexOf(10, got - 1) + 1
        if (!end) { if (st.offset + got >= size) break; want *= 2; continue } // a line still being written, or a very long one
        want = CHUNK
        let start = 0
        if (st.cut) { start = buf.indexOf(10) + 1; st.cut = false }
        while (start < end) {
          const nl = buf.indexOf(10, start), line = buf.subarray(start, nl)
          start = nl + 1
          if (!line.includes('"user"') && !line.includes('"assistant"') && !line.includes('queued_command')) continue
          let o
          try { o = JSON.parse(line.toString('utf8')) } catch { continue }
          try { this.record(o, src, st) } catch (e) { this.log('skipped a record:', e.message) }
        }
        st.offset += end
      }
    } finally { fs.closeSync(fd) }
  }

  // Subagents have their own files: one appearing is a start, its last record is a finish.
  readHelpers(src) {
    const all = this.chats.helperFiles(src).map((f) => this.chats.helper(src, f)).filter((h) => h?.size)
    for (const h of all) {
      let st = this.helpers.get(h.id)
      if (!st) {
        this.helpers.set(h.id, (st = { size: h.size, done: false }))
        if (h.at < Date.now() - DAY) { st.done = true; continue }
        h.parent = this.chats.starter(h, all)
        this.emit({ kind: 'helper', from: h.parent, to: h.id, t: h.started, title: h.name, helper: this.brief(h) }, h.brief || 'Its task could not be read.')
      } else if (st.size !== h.size) {
        st.size = h.size
        st.done = false
        if (this.ready) this.tick(h.id, h.at)
      }
      if (h.done && !st.done) {
        st.done = true
        this.emit({ kind: 'back', from: h.id, to: h.parent || src.id, t: h.at, title: h.name, helper: this.brief(h) }, h.said || 'It finished without a written report.')
      }
    }
  }
  brief(h) { return { id: h.id, kind: 'helper', parent: h.parent || h.session.id, session: h.session.id, name: this.mask(h.name).slice(0, 80), type: h.type && this.mask(h.type), at: h.at, started: h.started } }

  start() {
    const t0 = Date.now()
    let list = [], listed = 0
    const look = () => {
      if (Date.now() - listed > 4000) { this.chats.snapshot(); list = this.chats.sessions.filter((s) => s.mtime > Date.now() - DAY); listed = Date.now() }
      for (const s of list) { this.readNew(s); this.readHelpers(s) }
    }
    look()
    this.events.sort((a, b) => a.t - b.t)
    this.ticks.sort((a, b) => a[0] - b[0])
    this.ready = true
    this.log(`ready: ${this.chats.last.nodes.length - 1} things on the globe, ${this.events.length} events from the last day, read in ${Date.now() - t0} ms`)
    this.timers = [
      setInterval(() => { try { look() } catch (e) { this.log('feed:', e.message) } }, 700),
      setInterval(() => { for (const s of this.subs) s.res.write(': still here\n\n') }, 20_000),
    ]
  }

  /** The last hour that had anything in it, for the replay. */
  lastHour() {
    const end = this.events.at(-1)?.t || Date.now()
    const to = Date.now() - end < HOUR ? Date.now() : end, from = to - HOUR
    return { from, to, events: this.events.filter((e) => e.t >= from && e.t <= to), ticks: this.ticks.filter(([t]) => t >= from && t <= to), waiting: this.waiting() }
  }
  /** Messages between sessions in the last day. */
  links() {
    const n = new Map()
    for (const e of this.events) if (e.kind === 'message') n.set(e.from + ' ' + e.to, (n.get(e.from + ' ' + e.to) || 0) + 1)
    return [...n].map(([k, count]) => ({ from: k.split(' ')[0], to: k.split(' ')[1], count }))
  }
  subscribe(res, clean) {
    const s = { res, send: (type, data) => { const d = clean ? clean(type, data) : data; if (d) res.write(`event: ${type}\ndata: ${JSON.stringify(d)}\n\n`) } }
    this.subs.add(s)
    res.write('retry: 2000\n\n')
    res.on('close', () => this.subs.delete(s))
  }
}
