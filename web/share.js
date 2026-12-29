// The share picture. This page only has the anonymous copy of the data, so there's nothing private here to leak.
// The preview is the exact file that gets saved. Nothing is uploaded.
import { plural } from './panel.js'

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const SHAPES = { wide: [1600, 900], square: [1200, 1200] }

/** Keep only the parts of a PNG that hold the picture: no text, times or color profiles. */
export async function bare(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer), keep = [b.subarray(0, 8)]
  for (let i = 8; i < b.length;) { const len = v.getUint32(i) + 12, type = String.fromCharCode(...b.subarray(i + 4, i + 8)); if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(type)) keep.push(b.subarray(i, i + len)); i += len }
  return new Blob(keep, { type: 'image/png' })
}

export function startShare({ projects, count, rename, shoot }) {
  // your own labels are kept in this browser, under the made-up name
  const KEY = 'swarm-viewer.labels'
  let labels = {}
  try { labels = JSON.parse(localStorage.getItem(KEY)) || {} } catch {}
  const made = new Map(projects.map((p) => [p, p.name]))
  for (const p of projects) if (labels[made.get(p)]) rename(p, labels[made.get(p)])
  let shape = 'wide', totals = true, url = null, turn = 0, timer

  const body = document.getElementById('panel-body')
  body.innerHTML = `<h1>Share a picture</h1><p class="purpose">Real names, text and dates are already gone. Swarm names are made up. Type your own if you like.</p>
    <img id="shot" alt="The picture that will be saved">
    <div class="pick"><label><input type="radio" name="shape" value="wide" checked>Wide</label><label><input type="radio" name="shape" value="square">Square</label><label><input type="checkbox" id="totals" checked>Show totals</label></div>
    <a id="save" download="swarm-viewer.png">Save picture</a>
    <h2>Swarm names</h2><ul class="swarms">${projects.map((p, i) => `<li><i class="dot" style="--d:${p.color}"></i><input data-i="${i}" maxlength="40" aria-label="Name for ${esc(made.get(p))}" placeholder="${esc(made.get(p))}" value="${esc(labels[made.get(p)] || '')}" autocomplete="off" spellcheck="false"></li>`).join('')}</ul>`

  async function draw() {
    const mine = ++turn, [w, h] = SHAPES[shape], { out, ctx, spots } = shoot(w, h), u = Math.min(w, h) / 900, used = []
    ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
    const font = (n, i) => (n.kind === 'you' ? `500 ${30 * u}px ui-serif, Georgia, serif` : `600 ${Math.max(16, (projects.length > 25 ? 19 : 25) - i * 0.12) * u}px ui-sans-serif, system-ui, sans-serif`)
    const write = (t, x, y, color) => { ctx.lineWidth = 7 * u; ctx.strokeStyle = '#0a0f16dd'; ctx.strokeText(t, x, y); ctx.fillStyle = color; ctx.fillText(t, x, y) }
    const corner = 26 * u, foot = h - 34 * u
    used.push([0, h - 62 * u, w, h], [w - 470 * u, h - 92 * u, w, h])
    spots.forEach(({ n, color, x, y, front }, i) => {
      if (!front) return
      ctx.font = font(n, i)
      const tw = ctx.measureText(n.name).width, th = 32 * u, gap = 17 * u
      for (const [a, b] of [[x + gap, y], [x - gap - tw, y], [x - tw / 2, y + 30 * u], [x - tw / 2, y - 30 * u]]) {
        const r = [a - 6, b - th / 2, a + tw + 6, b + th / 2]
        if (r[0] < 6 || r[2] > w - 6 || r[1] < 4 || used.some((o) => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1])) continue
        used.push(r); write(n.name, a, b, color)
        return
      }
    })
    const right = (t, y, font, color) => { ctx.font = font; write(t, w - corner - ctx.measureText(t).width, y, color) }
    right('Swarm Viewer for Claude Code agents', foot - 30 * u, `600 ${22 * u}px ui-sans-serif, system-ui, sans-serif`, '#e6ebf1')
    right('github.com/dimucciojonathan/swarm-viewer', foot, `400 ${20 * u}px ui-sans-serif, system-ui, sans-serif`, '#9aa8b8')
    ctx.font = `400 ${22 * u}px ui-sans-serif, system-ui, sans-serif`
    if (totals) write(`${plural(count.swarm, 'swarm')}, ${plural(count.session, 'session')}, ${plural(count.subagent, 'subagent')}`, corner, foot, '#9aa8b8')
    const blob = await bare(await new Promise((ok) => out.toBlob(ok, 'image/png')))
    if (mine !== turn) return
    if (url) URL.revokeObjectURL(url)
    url = URL.createObjectURL(blob)
    document.getElementById('shot').src = document.getElementById('save').href = url
  }
  const soon = () => { clearTimeout(timer); timer = setTimeout(draw, 250) }
  let mine = [...body.childNodes]
  body.addEventListener('input', (e) => {
    const t = e.target
    if (t.name === 'shape') shape = t.value
    else if (t.id === 'totals') totals = t.checked
    else if (t.dataset.i) {
      const p = projects[t.dataset.i], v = t.value.trim()
      if (v) labels[made.get(p)] = v; else delete labels[made.get(p)]
      try { localStorage.setItem(KEY, JSON.stringify(labels)) } catch {}
      rename(p, v || made.get(p))
    }
    soon()
  })
  return Object.assign(soon, { reopen: () => { body.replaceChildren(...mine); soon() } }) // clicking the globe replaces the panel; this brings it back
}
