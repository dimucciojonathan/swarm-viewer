// Live events from the chat files, shown as they happen, and a labelled replay when it's quiet.
import { eventTitle } from './panel.js'

const QUIET_MS = 45_000 // no events and no steps for this long starts the replay
const REPLAY_SPEED = 40 // one minute of the past takes about 1.5 seconds
const $ = (id) => document.getElementById(id)
const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

export async function startLive(api) {
  const { G, colorOf, GOLD } = api
  const load = api.get
  const root = $('live'), list = $('feed'), state = $('live-state'), button = $('replay')
  const get = (id) => G.byId.get(id)
  const colorFor = (e) => (e.kind === 'you' || e.kind === 'needs' ? GOLD : e.kind === 'back' ? colorOf(get(e.to)) : get(e.from)?.kind === 'lead' && get(e.to)?.kind !== 'you' ? colorOf(get(e.to)) : colorOf(get(e.from)))
  let feed = await load('/api/feed')
  let last = Date.now() - 38_000, replay = null, online = true

  // ---- the lines
  let lines = []
  function row(e) {
    const li = document.createElement('li'), b = document.createElement('button'), dot = document.createElement('i'), s = document.createElement('span'), t = document.createElement('time')
    dot.className = 'dot'; dot.style.setProperty('--d', colorFor(e))
    s.textContent = e.title && (e.kind === 'helper' || e.kind === 'back') ? `Subagent ${e.kind === 'back' ? 'back' : 'started'}: ${e.title}` : eventTitle(e)
    s.title = eventTitle(e)
    if (e.kind === 'needs') b.className = 'needs'
    t.textContent = G.anon ? '' : clock(e.t)
    b.append(dot, s, t)
    b.onclick = () => { stopReplay(); api.select(e.kind === 'reply' || e.kind === 'needs' ? e.from : get(e.to)?.pos ? e.to : e.from, e) }
    li.append(b)
    return li
  }
  const known = (e) => get(e.from)?.pos && get(e.to)?.pos
  // chats and helpers that began after this page was opened
  const joinHelper = (e) => (e.helper ? get(e.helper.id) || api.addNode(e.helper) : null)
  let asked = 0
  const e_helper = (events, id) => events.find((e) => e.helper?.id === id)?.helper.id // it brings its own details
  async function meet(events) {
    if (events.some((e) => [e.from, e.to, e.helper?.parent].some((id) => id && !get(id) && id !== e_helper(events, id))) && Date.now() - asked > 5000) {
      asked = Date.now()
      try { for (const n of (await load('/api/globe')).nodes) if (!get(n.id)) api.addNode(n) } catch {}
    }
    events.forEach(joinHelper)
  }
  function add(e) { lines.unshift(e); lines = lines.slice(0, 5); list.prepend(row(e)); while (list.children.length > 5) list.lastChild.remove() }
  function fill(events) { lines = events.filter(known).slice(-5).reverse(); list.replaceChildren(...lines.map(row)) }

  // ---- one event on the globe
  function show(e) {
    const h = joinHelper(e)
    if (e.helper) { if (h) h.working = e.kind === 'helper' && !replay }
    if (!known(e)) return
    const from = get(e.from), to = get(e.to), color = colorFor(e)
    add(e)
    api.nameFor(from, 4500); api.nameFor(to, 6500)
    api.turnTo(from.kind === 'you' || from.kind === 'lead' ? to : from)
    if (from === to) { api.ripple(from, color); api.heat(from, 1) } else {
      api.heat(from, 0.5)
      if (e.kind === 'needs') api.ripple(from, GOLD)
      api.comet(from, to, color, () => { api.ripple(to, color); api.heat(to, 1) })
    }
  }
  function markNeeds(ids) {
    for (const n of G.nodes) n.needs = false
    for (const id of ids) if (get(id)) get(id).needs = true
  }

  // ---- live
  const src = new EventSource('/api/live' + (api.share ? '?anon=1' : ''))
  src.addEventListener('event', async (m) => {
    const e = JSON.parse(m.data)
    e.t ??= Date.now()
    last = Date.now()
    stopReplay()
    await meet([e])
    show(e)
    if (!G.anon) feed.events.push(e)
    markNeeds(e.waiting)
    const n = get(e.from)?.kind === 'you' ? get(e.to) : get(e.from)
    if (n && e.kind !== 'back') { n.working = e.kind !== 'reply' && e.kind !== 'needs'; n.at = Date.now() }
  })
  src.addEventListener('waiting', (m) => markNeeds(JSON.parse(m.data).waiting))
  src.addEventListener('tick', (m) => {
    const { node, t } = JSON.parse(m.data), n = get(node)
    last = Date.now()
    if (replay?.auto) stopReplay() // someone is working again
    if (replay) return
    if (n) { n.working = true; n.at = t || Date.now(); api.heat(n, 0.45); if (n.steps !== null && n.steps !== undefined) { n.steps++; api.step(n) } } // one real step: a tool was used
  })
  src.onerror = () => { online = false; label() }
  src.onopen = async () => { if (!online) { online = true; await refresh(); if (!replay) fill(feed.events) } label() }

  // ---- replay of the last hour with activity, always labelled
  async function refresh() { try { feed = await load('/api/feed'); await meet(feed.events); markNeeds(feed.waiting) } catch {} }
  async function startReplay(auto) {
    if (replay) return
    const me = (replay = { at: 0, i: 0, plan: [], auto })
    await refresh()
    if (replay !== me) return
    const all = [...feed.events.map((e) => [e.t, e]), ...feed.ticks.map(([t, n]) => [t, null, n])].sort((a, b) => a[0] - b[0])
    if (!feed.events.length) { replay = null; return label() }
    let at = 0.8, prev = all[0][0], shown = -9
    for (const [t, e, n] of all) {
      at += Math.min(2.5, (t - prev) / 1000 / REPLAY_SPEED)
      if (e) { at = Math.max(at, shown + 1.15); shown = at }
      me.plan.push([at, e, n]); prev = t
    }
    list.replaceChildren(); lines = []
    let before = performance.now()
    const step = (now) => {
      if (replay !== me) return
      me.at += Math.min(0.1, (now - before) / 1000); before = now
      for (; me.i < me.plan.length && me.plan[me.i][0] <= me.at; me.i++) { const [, e, n] = me.plan[me.i]; e ? show(e) : api.heat(get(n), 0.3) }
      if (me.i >= me.plan.length && me.at > me.plan.at(-1)[0] + 6) { stopReplay(); last = Date.now() - QUIET_MS + 20_000; return }
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
    label()
  }
  function stopReplay() { if (!replay) return; replay = null; fill(feed.events); label() }
  function label() {
    root.className = !online ? 'off' : replay ? 'replay' : ''
    state.textContent = !online ? 'Not connected' : replay ? G.anon ? 'Replay' : `Replay, ${clock(feed.from)} to ${clock(feed.to)}` : 'Live'
    button.textContent = replay ? 'Back to live' : 'Replay last hour'
    button.hidden = !online || (!replay && !feed.events.length)
  }
  button.onclick = () => { if (replay) { stopReplay(); last = Date.now() } else startReplay(false) }
  setInterval(() => { if (online && !replay && !document.hidden && Date.now() - last > QUIET_MS) startReplay(true) }, 3000)

  // names, states and last steps move on while the page is open
  setInterval(async () => {
    if (document.hidden || !online) return
    try { for (const n of (await load('/api/globe')).nodes) { const m = get(n.id); if (m) { if (!api.share) api.rename(m, n.name); Object.assign(m, { working: n.working, at: n.at ?? m.at, step: n.step, steps: n.steps }) } else if (n.kind !== 'helper') api.addNode(n) } } catch {}
  }, 15_000)

  addEventListener('renamed', () => list.replaceChildren(...lines.map(row)))
  markNeeds(feed.waiting)
  fill(feed.events)
  label()
}
