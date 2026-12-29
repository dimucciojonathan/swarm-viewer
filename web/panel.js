// The side panel: what something is, who started it, what it's doing and the instructions it follows.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
export const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return plural(m, 'minute') + ' ago'
  if (m < 36 * 60) return plural(Math.round(m / 60), 'hour') + ' ago'
  return plural(Math.round(m / 1440), 'day') + ' ago'
}
const when = (t) => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// ---- small Markdown renderer. Everything is escaped first.
function inline(s) {
  const codes = []
  s = esc(s).replace(/`([^`]+)`/g, (_, c) => `\u0001${codes.push(c) - 1}\u0001`)
  s = s.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${codes[i]}</code>`)
}
export function markdown(src) {
  const lines = src.replace(/\r/g, '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '').split('\n')
  const isItem = (l) => /^\s*([-*+]|\d+[.)])\s+/.test(l)
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim()))
  let i = 0
  function list() {
    const depth = (l) => /^\s*/.exec(l)[0].length
    const base = depth(lines[i]), tag = /^\s*\d/.test(lines[i]) ? 'ol' : 'ul'
    const start = tag === 'ol' ? ` start="${parseInt(lines[i])}"` : ''
    let html = ''
    while (i < lines.length && isItem(lines[i]) && depth(lines[i]) >= base) {
      let text = lines[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, '').replace(/^\[( |x)\]\s/i, (m) => (m[1] === ' ' ? '☐ ' : '☑ ')), sub = ''
      while (i < lines.length && lines[i].trim() && depth(lines[i]) > base) {
        if (isItem(lines[i])) sub += list()
        else text += ' ' + lines[i++].trim()
      }
      html += `<li>${inline(text)}${sub}</li>`
      if (i + 1 < lines.length && !lines[i].trim() && isItem(lines[i + 1]) && depth(lines[i + 1]) >= base) i++
    }
    return `<${tag}${start}>${html}</${tag}>`
  }
  let out = ''
  while (i < lines.length) {
    const l = lines[i]
    let m
    if (!l.trim()) i++
    else if ((m = /^\s*(```|~~~)/.exec(l))) {
      const code = []
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[1]); i++) code.push(lines[i])
      i++
      out += `<pre><code>${esc(code.join('\n'))}</code></pre>`
    } else if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { out += m[1].length < 3 ? `<h3>${inline(m[2])}</h3>` : `<h4>${inline(m[2])}</h4>`; i++ }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out += '<hr>'; i++ }
    else if (l.includes('|') && /^\s*\|?[\s:|-]*-[\s:|-]*$/.test(lines[i + 1] || '') && lines[i + 1].includes('|')) {
      out += `<div class="tbl"><table><tr>${cells(l).map((c) => `<th>${c}</th>`).join('')}</tr>`
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) out += `<tr>${cells(lines[i]).map((c) => `<td>${c}</td>`).join('')}</tr>`
      out += '</table></div>'
    } else if (/^\s*>/.test(l)) {
      const q = []
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''))
      out += `<blockquote>${inline(q.join(' '))}</blockquote>`
    } else if (isItem(l)) out += list()
    else {
      const p = [lines[i++]]
      while (i < lines.length && lines[i].trim() && !isItem(lines[i]) && !/^(#{1,6}\s|\s*(```|~~~|>))/.test(lines[i])) p.push(lines[i++])
      out += `<p>${inline(p.join(' '))}</p>`
    }
  }
  return out
}

// ---- panel contents
const body = document.getElementById('panel-body')
let G, colorOf, go, get, token = 0
export function setup(graph, color, select, load) { G = graph; colorOf = color; go = select; get = load }

/** You, then whatever started what, down to this one. */
export const chain = (n) => { const c = []; for (let x = n, k = 0; x && k < 20; x = G.byId.get(x.parent), k++) c.unshift(x); return c }
const goBtn = (n) => `<button data-go="${esc(n.id)}">${esc(n.name)}</button>`
const kids = (n, kind) => G.nodes.filter((x) => x.kind === kind && (kind === 'session' ? x.project === n.id : x.parent === n.id))
const state = (n) => `<p class="status ${n.working ? 'working' : ''}"><i class="dot"></i>${n.working ? 'Working now' : n.at ? 'Last active ' + ago(n.at) : 'Not working right now'}</p>`
const rows = (list, small) => `<ul class="rows">${list.map((k) => `<li><button data-go="${esc(k.id)}"><b>${esc(k.name)}</b><small>${esc(small(k))}</small></button></li>`).join('')}</ul>`
const what = (n) => (n.working ? 'Working now' : n.at ? ago(n.at) : '') + (n.type ? `${n.working || n.at ? ', ' : ''}${n.type}` : '')

function trail(n) {
  const kind = { project: 'project', session: 'session', helper: 'subagent', lead: 'session' }
  return `<ol class="trail">${chain(n).map((x) => `<li style="--d:${colorOf(x)}">${x === n ? `<b>${esc(x.name)}</b>` : goBtn(x)}${kind[x.kind] ? `<small>${kind[x.kind]}</small>` : ''}</li>`).join('')}</ol>`
}

function youBody() {
  const s = G.nodes.filter((n) => n.kind === 'session' || n.kind === 'lead'), busy = s.filter((n) => n.working), asks = G.nodes.filter((n) => n.needs)
  const p = G.nodes.filter((n) => n.kind === 'project').length, h = G.nodes.filter((n) => n.kind === 'helper').length
  return `<h1>You</h1><p class="purpose">${plural(p, 'project')}, ${plural(s.length, 'session')} and ${plural(h, 'subagent')}${G.days ? ` in the last ${plural(G.days, 'day')}` : ''}.</p>
    ${asks.length ? `<h2>Waiting for your answer</h2>${rows(asks, what)}` : ''}${busy.length ? `<h2>Working now</h2>${rows(busy, (n) => G.byId.get(n.project)?.name || '')}` : ''}
    <h2>Latest sessions</h2>${rows([...s].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 12), (n) => [G.byId.get(n.project)?.name, n.at && ago(n.at)].filter(Boolean).join(', '))}`
}
function projectBody(n) {
  const s = kids(n, 'session'), h = G.nodes.filter((x) => x.kind === 'helper' && G.byId.get(x.session)?.project === n.id).length
  return `<h1>${esc(n.name)}</h1><p class="purpose">${plural(s.length, 'session')}, ${plural(h, 'subagent')}</p><div id="where"></div>
    <h2>Sessions</h2>${rows(s.slice(0, 40), what)}<h2>Instructions its sessions follow</h2><div id="files"></div>`
}
function workerBody(n) {
  const helper = n.kind === 'helper', subs = kids(n, 'helper'), step = n.step
  const talk = new Map()
  for (const l of G.links) { if (l.to === n.id) talk.set(l.from, (talk.get(l.from) || 0) + l.count); if (l.from === n.id) talk.set(l.to, (talk.get(l.to) || 0) + l.count) }
  return `<h1>${esc(n.name)}</h1>${state(n)}${n.needs ? '<p class="flag">Waiting for your answer.</p>' : ''}
    <h2>Who started it</h2><p id="by"></p><blockquote id="prompt" class="prompt" hidden></blockquote>${trail(n)}
    <h2>What it’s doing</h2><dl class="facts">${step ? `<dt>Last step</dt><dd id="step">${esc(step.did)}${step.detail ? `: ${esc(step.detail)}` : ''}</dd>` : ''}${n.steps ? `<dt>Steps</dt><dd>${n.steps.toLocaleString('en-US')} so far, one small dot each</dd>` : ''}${n.started ? `<dt>Started</dt><dd>${when(n.started)}</dd>` : ''}${n.type ? `<dt>Type</dt><dd>${esc(n.type)}</dd>` : ''}<dt id="model-t" hidden>Model</dt><dd id="model" hidden></dd></dl><div id="said"></div>
    <h2>Instruction ${helper ? 'file' : 'files'}</h2><div id="files"></div>
    ${talk.size ? `<h2>Messages with other sessions, last day</h2>${rows([...talk.keys()].map((id) => G.byId.get(id)).filter(Boolean), (o) => plural(talk.get(o.id), 'message'))}` : ''}
    ${subs.length ? `<h2>${plural(subs.length, 'subagent')} it started</h2>${rows(subs.slice().reverse().slice(0, 40), what)}` : ''}`
}

function showFiles(list, empty) {
  const box = document.getElementById('files')
  if (!box) return
  if (!list.length) { box.innerHTML = `<p class="purpose">${esc(empty)}</p>`; return }
  box.innerHTML = list.map((f, i) => `<details ${i ? '' : 'open'}><summary>${esc(f.path)}<small>${esc(f.note)}, changed ${ago(f.changed)}</small></summary><div class="md">${markdown(f.text)}</div></details>`).join('')
}
async function fill(n) {
  const mine = ++token
  let d
  try { d = await get('/api/detail?id=' + encodeURIComponent(n.id)) } catch { d = null }
  if (mine !== token) return
  if (!d) return showFiles([], 'The details could not be loaded. Is Swarm Viewer still running?')
  const set = (id, text) => { const e = document.getElementById(id); if (e && text) { e.textContent = text; e.hidden = false } return e }
  if (n.kind === 'project') { if (d.path) document.getElementById('where').innerHTML = `<p class="path">${esc(d.path)}</p>`; return showFiles(d.files, 'No CLAUDE.md found for this project.') }
  const p = G.byId.get(d.by)
  document.getElementById('by').innerHTML = d.by === 'you' ? 'You, with this prompt:' : d.by === 'program' ? 'A program or script using Claude Code, with this prompt:' : p ? `${goBtn(p)} gave it this task:` : 'Another session, with this message:'
  const q = set('prompt', d.prompt)
  if (q && q.scrollHeight > 260) { q.classList.add('long'); q.onclick = () => q.classList.remove('long') }
  if (d.step) { const e = document.getElementById('step'); if (e) e.textContent = d.step }
  if (d.model) { set('model', d.model); document.getElementById('model-t').hidden = false }
  if (d.said) document.getElementById('said').innerHTML = `<details><summary>${n.kind === 'helper' && d.done ? 'What it reported back' : 'The last thing it said'}</summary><div class="md">${markdown(d.said)}</div></details>`
  showFiles(d.files, n.kind === 'helper' ? (d.type ? `“${d.type}” is built in or comes from a plugin, so there’s no file of yours to show. Its task above is what it was told.` : 'No file of its own. Its task above is what it was told.') : 'No CLAUDE.md found for this session.')
}

// ---- one event: who, when and the text itself
const nameOf = (id) => G.byId.get(id)?.name || 'a subagent'
export function eventTitle(e) {
  const a = nameOf(e.from), b = nameOf(e.to)
  if (G.anon) { // names are the same for every session here, so say which swarm
    const in_ = (id) => { const n = G.byId.get(id), p = G.byId.get(n?.project || G.byId.get(n?.session)?.project); return p?.name || 'a swarm' }
    return { you: `Prompt to ${in_(e.to)}`, message: `${in_(e.from)} to ${in_(e.to)}`, reply: `Answer from ${in_(e.from)}`, needs: `Question from ${in_(e.from)}`, helper: `Subagent started in ${in_(e.from)}`, back: `Subagent back to ${in_(e.to)}` }[e.kind]
  }
  return { you: e.how === 'program' ? `Prompt to ${b}` : `You to ${b}`, message: `${a} to ${b}`, reply: `Answer from ${a}`, needs: `Needs you: ${a}`, helper: `Subagent started by ${a}`, back: `Subagent back to ${b}` }[e.kind]
}
export async function renderEvent(e) {
  const mine = ++token, ends = [G.byId.get(e.from), G.byId.get(e.to)].filter((n, i, l) => n && l.indexOf(n) === i)
  const how = e.kind === 'you' ? { answered: ', answering its question', program: ', sent by a program or script' }[e.how] || '' : ''
  body.innerHTML = `<h1>${esc(eventTitle(e))}</h1><p class="purpose">${esc(e.title || '')}</p>${G.anon ? '' : `<p class="status">${when(e.t)}${how}</p>`}<ol class="trail">${ends.map((n) => `<li style="--d:${colorOf(n)}">${goBtn(n)}</li>`).join('')}</ol><div class="md letter" id="letter"></div>`
  if (G.anon) return
  let text = null
  try { text = (await get('/api/event?id=' + encodeURIComponent(e.id))).text } catch {}
  if (mine === token) document.getElementById('letter').innerHTML = text === null ? '<p class="purpose">This message is no longer loaded.</p>' : markdown(text)
}

export function render(n) {
  token++
  if (G.anon) {
    const p = G.byId.get(n.project || G.byId.get(n.session)?.project)
    const inside = n.kind === 'project' ? kids(n, 'session') : []
    body.innerHTML = n.kind === 'you' ? '<h1>You</h1>' : n.kind === 'project' ? `<h1>${esc(n.name)}</h1><p class="purpose">${plural(inside.length, 'session')}</p>` : `<h1>${n.kind === 'helper' ? 'A subagent' : 'A session'}${p ? ` in ${esc(p.name)}` : ''}</h1>${state(n)}<p class="purpose">${plural(kids(n, 'helper').length, 'subagent')} started</p>`
    return
  }
  body.innerHTML = n.kind === 'you' ? youBody() : n.kind === 'project' ? projectBody(n) : workerBody(n)
  if (n.kind !== 'you') fill(n)
}
body.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.go) go(b.dataset.go) })
