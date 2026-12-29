import * as THREE from './three/three.module.js'
import { OrbitControls } from './three/OrbitControls.js'
import * as Panel from './panel.js'
import { startLive } from './live.js'
import { startShare } from './share.js'
import { R, FADE, addSkin, addGlow } from './skin.js'
import { V, ring, around, place, layout, seed, inner, MAX_STEPS } from './layout.js'

const SPARE_NODES = 400
const GOLD = '#ffd28a', WHITE = '#ffffff'
const COLORS = ['#ff8d6e', '#45cdb4', '#62aefc', '#a994ff', '#f283c8', '#a9cf62', '#e3c55b', '#7fd4e8', '#d79bff', '#ff9fa8']
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const $ = (id) => document.getElementById(id)
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const SHARE = location.pathname === '/share'

start().catch((e) => {
  console.error(e)
  document.body.insertAdjacentHTML('beforeend', '<p id="oops">The globe could not load. Check that Swarm Viewer is still running, then reload.</p>')
})

async function start() {
  // the share page only ever asks for the anonymous copy, so real names never reach it
  const get = async (p) => { const r = await fetch(p + (SHARE ? (p.includes('?') ? '&' : '?') + 'anon=1' : '')); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json() }
  const G = await get('/api/globe')
  G.byId = new Map(G.nodes.map((n) => [n.id, n]))
  $('share-link').hidden = SHARE
  $('back').hidden = !SHARE || G.locked

  const you = G.byId.get('you')
  const { projects, helpers: helpersBy, scale, tiny, middle } = layout(G, G.byId)
  // with more projects than colors, a color is reused as far away from its first owner as possible
  const paint = (p, i) => {
    const near = (c) => Math.min(9, ...projects.slice(0, i).filter((q) => q.color === c && q.dir && p.dir).map((q) => q.dir.angleTo(p.dir)))
    p.color = i < COLORS.length ? COLORS[i] : COLORS.reduce((a, b) => (near(b) > near(a) ? b : a))
  }
  projects.forEach(paint)
  const colorOf = (n) => (n.kind === 'you' ? GOLD : n.kind === 'lead' ? WHITE : n.kind === 'project' ? n.color : n.kind === 'session' ? G.byId.get(n.project)?.color || WHITE : (() => { const s = G.byId.get(n.session); return s ? G.byId.get(s.project)?.color || WHITE : WHITE })())
  const nodes = G.nodes.filter((n) => n.pos)
  const few = nodes.length < 40 // a small swarm gets bigger dots and a closer view
  const total = (k) => G.nodes.filter((n) => n.kind === k).length
  if (nodes.length === 1) { $('note').hidden = false; $('note').textContent = `No Claude Code sessions found${G.days ? ` from the last ${G.days} days` : ''}. Start one and it appears here.`; $('hint').hidden = true; $('share-link').hidden = true } else if (G.left && (G.left.sessions || G.left.helpers)) { $('note').hidden = false; $('note').textContent = `Showing the newest ${total('session') + total('lead')} sessions and ${total('helper')} subagents. Older ones left out: ${G.left.sessions} sessions, ${G.left.helpers} subagents.` }

  // ---- scene
  const canvas = $('globe')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setClearColor('#0a0f16')
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(38, 1, 1, 2000)
  const face = projects[0] ? new THREE.Spherical().setFromVector3(middle).theta : 0.75
  const HOME = new THREE.Spherical(tiny ? 360 : few ? 385 : 410, 1.12, face)
  camera.position.setFromSpherical(HOME)
  const controls = new OrbitControls(camera, canvas)
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.045, enablePan: false, minDistance: 136, maxDistance: 560, zoomSpeed: 0.55, minPolarAngle: 0.18, maxPolarAngle: 2.6, autoRotate: !calm, autoRotateSpeed: 0.28 })

  const U = { time: { value: 0 }, px: { value: 1 }, focus: { value: 0 } }

  const small = G.nodes.some((n) => n.steps !== null && n.steps !== undefined)
  addSkin(scene, U)
  if (small) addGlow(scene, U, nodes.filter((n) => n.kind === 'session').map((n) => ({ dir: n.dir, color: new THREE.Color(colorOf(n)), reach: tiny ? 0.62 : 0.3, power: tiny ? 0.3 : 0.16 })))
  if (tiny) document.body.classList.add('tiny')

  // ---- lines
  const segs = { position: [], color: [], a: [], own: [] }
  const lineOwners = [] // [from, to] per line, used to light the lines of a picked agent
  function curve(a, b, lift) {
    const ra = a.length(), rb = b.length(), da = a.clone().normalize(), db = b.clone().normalize(), ang = da.angleTo(db)
    return (t) => {
      const s = Math.sin(ang)
      const d = ang < 1e-4 ? da.clone() : da.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(db, Math.sin(t * ang) / s)
      return d.multiplyScalar(ra + (rb - ra) * t + Math.sin(Math.PI * t) * lift * ang * R)
    }
  }
  function line(from, to, { alpha, lift = 0.1, steps = 40, ca, cb, side = 0 }) {
    const f = curve(from.pos, to.pos, lift), A = new THREE.Color(ca), B = new THREE.Color(cb), c = new THREE.Color()
    const nrm = from.pos.clone().cross(to.pos).normalize()
    const id = lineOwners.push([from, to]) - 1
    let prev = null
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, p = f(t).addScaledVector(nrm, Math.sin(Math.PI * t) * side)
      if (prev) for (const [q, u] of [[prev, (i - 1) / steps], [p, t]]) {
        segs.position.push(q.x, q.y, q.z); c.copy(A).lerp(B, u); segs.color.push(c.r, c.g, c.b)
        segs.a.push(alpha); segs.own.push(id)
      }
      prev = p
    }
  }
  for (const n of nodes) {
    const p = G.byId.get(n.parent)
    if (!p?.pos) continue
    const c = colorOf(n)
    if (n.kind === 'helper') line(p, n, { alpha: 0.55, lift: 0.25, steps: 8, ca: c, cb: c })
    else if (n.kind === 'session') line(p, n, { alpha: 0.5, lift: 0.2, steps: 24, ca: c, cb: c })
    else line(p, n, { alpha: 0.5, lift: 0.08, steps: 72, ca: n.kind === 'lead' ? GOLD : WHITE, cb: c })
  }
  // real messages between sessions: one fine strand for a few, a small bundle for many
  for (const l of G.links) {
    const a = G.byId.get(l.from), b = G.byId.get(l.to)
    if (!a?.pos || !b?.pos) continue
    const strands = Math.min(9, 1 + Math.round(Math.log2(l.count)))
    for (let i = 0; i < strands; i++) line(a, b, { alpha: 0.2, lift: 0.09 + 0.014 * i, side: (i % 2 ? -1 : 1) * (i + 1) * 0.95, steps: 64, ca: colorOf(a), cb: colorOf(b) })
  }
  const lg = new THREE.BufferGeometry()
  const wide = (k) => (k === 'position' || k === 'color' ? 3 : 1)
  const LINE_ROOM = segs.a.length + SPARE_NODES * 16 // helpers that start while the page is open
  for (const [k, d] of [...Object.entries(segs), ['hi', []]]) {
    const a = new Float32Array(LINE_ROOM * wide(k))
    a.set(d)
    lg.setAttribute(k, new THREE.BufferAttribute(a, wide(k)))
  }
  const hiL = lg.getAttribute('hi')
  lg.setDrawRange(0, segs.a.length)
  scene.add(new THREE.LineSegments(lg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 color; attribute float a, hi; varying vec3 c; varying float va; uniform float focus; ${FADE}
      void main(){ c = color; va = a * (.2 + .8 * facing(position)) * mix(1., mix(.30, 1.9, hi), focus); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec3 c; varying float va; void main(){ gl_FragColor = vec4(c, va); }`, // still on purpose: only real events move
  })))

  // ---- agents
  const dot = tiny ? 2.5 : few ? 1.7 : Math.min(1, Math.max(0.42, scale * 1.15))
  const SIZE = { you: 18, lead: 13, project: 7 * dot, session: 10.5 * dot, helper: 3.4 * Math.max(0.6, dot) }
  const N = nodes.length + SPARE_NODES
  const pg = new THREE.BufferGeometry()
  const buf = { position: new Float32Array(N * 3), color: new Float32Array(N * 3), size: new Float32Array(N), glow: new Float32Array(N), kind: new Float32Array(N), seed: new Float32Array(N), hi: new Float32Array(N) }
  function fill(n, i) {
    n.i = i
    n.heat = 0
    const c = new THREE.Color(n.kind === 'lead' ? WHITE : colorOf(n))
    buf.position.set(n.pos.toArray(), i * 3); buf.color.set([c.r, c.g, c.b], i * 3)
    buf.size[i] = SIZE[n.kind]
    buf.kind[i] = n.kind === 'project' ? 1 : 0; buf.seed[i] = (i * 0.618) % 1
  }
  nodes.forEach(fill)
  for (const [k, d] of Object.entries(buf)) pg.setAttribute(k, new THREE.BufferAttribute(d, k === 'position' || k === 'color' ? 3 : 1))
  scene.add(new THREE.Points(pg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    // the sprite is 5x the dot, which leaves room for the glow
    vertexShader: `attribute vec3 color; attribute float size, glow, kind, seed, hi; varying vec3 c; varying float a, g, k; uniform float px, time, focus; ${FADE}
      void main(){ vec4 m = modelViewMatrix * vec4(position,1.); c = color; k = kind; g = glow * (.72 + .28 * sin(time * 1.5 + seed * 6.28)) + hi * .5;
        a = (.26 + .74 * facing(position)) * mix(1., mix(.42, 1., hi), focus); gl_PointSize = px * 5. * clamp(size * 330. / -m.z, size > 3. ? 3.4 : 1.6, 30.); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `varying vec3 c; varying float a, g, k;
      void main(){ float d = length(gl_PointCoord - .5) * 10.; if (d > 5.) discard; float w = fwidth(d);
        float core = 1. - smoothstep(1. - w, 1. + w, d); float hole = k * (1. - smoothstep(.52 - w, .52 + w, d));
        float halo = exp(-d * d * .55) * .16 + g * (exp(-d * d * .22) * .5 + exp(-d * 1.1) * .28) * smoothstep(5., 3., d);
        vec3 col = mix(c, vec3(1.), .34 * core * (1. - smoothstep(0., .9, d)) * (1. - k));
        float o = max(core * (1. - hole * .85), halo) * a; if (o < .003) discard; gl_FragColor = vec4(col, o); }`,
  })))
  const hiP = pg.getAttribute('hi'), glowP = pg.getAttribute('glow'), sizeP = pg.getAttribute('size')
  pg.setDrawRange(0, nodes.length)

  // ---- steps: on a small globe, one dot for every tool a session has used. New ones appear as they happen.
  const SEEDS = small ? 12 * MAX_STEPS : 0
  let seeds = 0
  const sg = new THREE.BufferGeometry()
  if (small) {
    for (const k of ['position', 'color']) sg.setAttribute(k, new THREE.BufferAttribute(new Float32Array(SEEDS * 3), 3))
    sg.setAttribute('born', new THREE.BufferAttribute(new Float32Array(SEEDS), 1))
    const pts = new THREE.Points(sg, new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 color; attribute float born; varying vec3 c; varying float a; uniform float px, time, focus; ${FADE}
        void main(){ vec4 m = modelViewMatrix * vec4(position,1.); c = color; float fresh = born < 0. ? 0. : exp(-(time - born) * .8); a = (.12 + .88 * facing(position)) * (.72 + .28 * fresh) * mix(1., .6, focus); gl_PointSize = px * clamp((${tiny ? '9.5' : '5.2'} + 9. * fresh) * 330. / -m.z, 2.4, 20.); gl_Position = projectionMatrix * m; }`,
      fragmentShader: 'varying vec3 c; varying float a; void main(){ float d = length(gl_PointCoord - .5) * 2.; float w = fwidth(d); gl_FragColor = vec4(c, a * (1. - smoothstep(1. - w * 1.5, 1., d))); }',
    }))
    pts.frustumCulled = false
    scene.add(pts)
  }
  function step(n, born = -1) {
    if (!small || !n.pos || (n.kind !== 'session' && n.kind !== 'lead') || seeds >= SEEDS || (n.seeds || 0) >= MAX_STEPS) return
    const [x, y] = seed(n.seeds = (n.seeds || 0) + 1), p = around(n.dir, x * scale, y * scale).multiplyScalar(R * 1.012), c = new THREE.Color(colorOf(n))
    sg.attributes.position.set(p.toArray(), seeds * 3); sg.attributes.color.set([c.r, c.g, c.b], seeds * 3); sg.attributes.born.set([born], seeds)
    for (const k of ['position', 'color', 'born']) sg.attributes[k].needsUpdate = true
    sg.setDrawRange(0, ++seeds)
  }
  for (const n of nodes) for (let i = 0; i < Math.min(n.steps || 0, MAX_STEPS); i++) step(n)

  // ---- things that move: comets along the real routes, and ripples where they land
  const COMETS = 28, TAIL = 110, comets = []
  const cg = new THREE.BufferGeometry()
  const cb = { position: new Float32Array(COMETS * TAIL * 3), color: new Float32Array(COMETS * TAIL * 3), a: new Float32Array(COMETS * TAIL), s: new Float32Array(COMETS * TAIL) }
  for (const [k, d] of Object.entries(cb)) cg.setAttribute(k, new THREE.BufferAttribute(d, k === 'position' || k === 'color' ? 3 : 1).setUsage(THREE.DynamicDrawUsage))
  const RINGS = 28, rings = []
  const rg = new THREE.BufferGeometry()
  const rb = { position: new Float32Array(RINGS * 3), color: new Float32Array(RINGS * 3), a: new Float32Array(RINGS) }
  for (const [k, d] of Object.entries(rb)) rg.setAttribute(k, new THREE.BufferAttribute(d, k === 'a' ? 1 : 3).setUsage(THREE.DynamicDrawUsage))
  const moving = (geo, vertex, fragment) => { const p = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: vertex, fragmentShader: fragment })); p.frustumCulled = false; p.renderOrder = 3; scene.add(p) }
  moving(cg, `attribute vec3 color; attribute float a, s; varying vec3 c; varying float o; uniform float px; ${FADE}
      void main(){ vec4 m = modelViewMatrix * vec4(position,1.); c = color; o = a * (.3 + .7 * facing(position)); gl_PointSize = a <= 0. ? 0. : px * clamp(s * 330. / -m.z, 2., 60.); gl_Position = projectionMatrix * m; }`,
    `varying vec3 c; varying float o; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float k = exp(-d * d * 5.); gl_FragColor = vec4(mix(c, vec3(1.), k * k * .7 * o), k * o); }`)
  moving(rg, `attribute vec3 color; attribute float a; varying vec3 c; varying float g, o; uniform float px; ${FADE}
      void main(){ vec4 m = modelViewMatrix * vec4(position,1.); c = color; g = a; o = .3 + .7 * facing(position); gl_PointSize = a <= 0. ? 0. : px * clamp((14. + 42. * (1. - pow(1. - a, 2.2))) * 330. / -m.z, 4., 190.); gl_Position = projectionMatrix * m; }`,
    `varying vec3 c; varying float g, o; void main(){ float d = length(gl_PointCoord - .5) * 2.; float w = fwidth(d) * 1.4; float k = smoothstep(w * 1.6, 0., abs(d - .93)); if (k * (1. - g) < .004) discard; gl_FragColor = vec4(c, k * pow(1. - g, 1.4) * o * .9); }`)
  const ripple = (n, color) => { if (rings.length < RINGS) rings.push({ n, t: 0, c: new THREE.Color(color) }) }
  function comet(from, to, color, land) {
    if (comets.length >= COMETS) return land?.()
    const a = from.dir.angleTo(to.dir)
    const lift = from.kind === 'helper' || to.kind === 'helper' ? 0.25 : 0.1
    comets.push({ f: curve(from.pos, to.pos, lift), t: 0, ms: calm ? 1 : 1500 + a * 900, c: new THREE.Color(color), size: from.kind === 'helper' || to.kind === 'helper' ? 13 : 26, land })
  }
  function moveThings(dt) {
    for (let i = comets.length - 1; i >= 0; i--) { const c = comets[i]; c.t += (dt * 1000) / c.ms; if (c.t >= 1 && c.land) { c.land(); c.land = null } if (c.t > 1.35) comets.splice(i, 1) }
    for (let i = 0; i < COMETS; i++) {
      const c = comets[i]
      for (let j = 0; j < TAIL; j++) {
        const k = i * TAIL + j, u = c ? c.t - (j / TAIL) * 0.3 : -1
        if (!c || u <= 0 || u > 1) { cb.a[k] = 0; continue }
        const p = c.f(ease(u) * 0.55 + u * 0.45), f = 1 - j / TAIL
        cb.position.set([p.x, p.y, p.z], k * 3); cb.color.set([c.c.r, c.c.g, c.c.b], k * 3)
        cb.a[k] = (j ? 0.5 : 1) * f * f; cb.s[k] = c.size * (j ? 0.16 + 0.34 * f : 1)
      }
    }
    for (const a of Object.values(cg.attributes)) a.needsUpdate = true
    for (let i = rings.length - 1; i >= 0; i--) if ((rings[i].t += dt / 1.9) >= 1) rings.splice(i, 1)
    for (let i = 0; i < RINGS; i++) {
      const g = rings[i]
      rb.a[i] = g ? Math.max(0.001, g.t) : 0
      if (g) { rb.position.set(g.n.pos.toArray(), i * 3); rb.color.set([g.c.r, g.c.g, g.c.b], i * 3) }
    }
    for (const a of Object.values(rg.attributes)) a.needsUpdate = true
    const now = Date.now()
    for (const n of nodes) {
      n.heat *= Math.exp(-dt / 2.6)
      const busy = n.working
      glowP.array[n.i] = Math.min(1.7, (n.kind === 'you' ? 0.8 : busy ? 0.75 : 0) + n.heat)
      if (n.grow < 1) { n.grow = Math.min(1, n.grow + dt / 0.9); sizeP.array[n.i] = SIZE[n.kind] * ease(n.grow); sizeP.needsUpdate = true }
      if (n.needs && !calm && (n.beat = (n.beat ?? 0) + dt) > 2.6) { n.beat = 0; ripple(n, GOLD) }
    }
    glowP.needsUpdate = true
  }
  // a project, session or subagent that starts while the page is open joins the globe
  function addNode(h) {
    if (G.byId.has(h.id)) return G.byId.get(h.id)
    const p = G.byId.get(h.kind === 'session' ? h.project : h.parent)
    if (!p?.pos || nodes.length >= N) return null
    const n = { ...h, at: h.at || Date.now() }
    const free = (d) => Math.min(...nodes.map((o) => o.dir.angleTo(d)))
    const best = (list) => { let top = null, most = -1; for (const d of list) { const f = free(d); if (f > most + 0.02) { most = f; top = d } } return top }
    if (n.kind === 'helper') {
      const s = G.byId.get(n.session) || p, list = helpersBy.get(s.id) || helpersBy.set(s.id, []).get(s.id), i = list.length, [x, y] = ring(i, inner(s))
      place(n, around(s.dir, x * scale, y * scale), s.pos.length() - 1 + ((i * 7) % 5) * 0.55)
      list.push(n)
    } else if (n.kind === 'project') {
      projects.push(n); paint(n, projects.length - 1)
      place(n, best(Array.from({ length: 160 }, (_, i) => { const y = 0.6 - 1.2 * ((i + 0.5) / 160), r = Math.sqrt(1 - y * y); return V(Math.sin(i * 2.39996) * r, y, Math.cos(i * 2.39996) * r) })), R * 1.015)
    } else place(n, best(Array.from({ length: 24 }, (_, i) => around(p.dir, Math.cos(i * 0.785) * (0.12 + 0.07 * (i >> 3)) * scale, Math.sin(i * 0.785) * (0.12 + 0.07 * (i >> 3)) * scale))), R * 1.02)
    G.nodes.push(n); G.byId.set(n.id, n)
    fill(n, nodes.length)
    nodes.push(n)
    n.grow = 0
    buf.size[n.i] = 0
    for (const k of Object.keys(buf)) pg.getAttribute(k).needsUpdate = true
    pg.setDrawRange(0, nodes.length)
    const at = segs.a.length, c = colorOf(n)
    line(p, n, { alpha: 0.55, lift: n.kind === 'project' ? 0.08 : 0.25, steps: 8, ca: n.kind === 'project' ? WHITE : c, cb: c }) // SPARE_NODES leaves room for 16 points each
    for (const [k, d] of Object.entries(segs)) { const attr = lg.getAttribute(k), w = wide(k); attr.array.set(d.slice(at * w), at * w); attr.needsUpdate = true }
    lg.setDrawRange(0, segs.a.length)
    byRank.push(n)
    byRank.sort((a, b) => RANK[a.kind] - RANK[b.kind])
    $('note').hidden = true
    listAll()
    return n
  }

  // ---- the lit trail from his sentence to the agent
  let trail = null
  function drawTrail(n) {
    if (trail) { scene.remove(trail.group); trail.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() }); trail = null }
    if (!n || n === you) return
    const steps = Panel.chain(n), group = new THREE.Group(), mats = []
    steps.slice(1).forEach((to, i) => {
      const from = steps[i], f = curve(from.pos, to.pos, to.kind === 'helper' ? 0.25 : from === you ? 0.08 : 0.2)
      const pts = Array.from({ length: 49 }, (_, k) => f(k / 48))
      const m = new THREE.ShaderMaterial({
        uniforms: { p: { value: 0 }, A: { value: new THREE.Color(GOLD) }, B: { value: new THREE.Color(colorOf(to)).lerp(new THREE.Color(GOLD), 0.35) } }, transparent: true, depthWrite: false,
        vertexShader: `varying float t; varying float fa; ${FADE} void main(){ t = uv.x; fa = .12 + .88 * facing(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
        fragmentShader: `uniform float p; uniform vec3 A, B; varying float t, fa; void main(){ if (t > p) discard; float head = smoothstep(.14, 0., p - t) * step(p, .999); gl_FragColor = vec4(mix(mix(A, B, t), vec3(1.), head), fa * .95); }`,
      })
      mats.push(m)
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, to.kind === 'helper' ? 0.07 : 0.15, 6), m))
    })
    scene.add(group)
    trail = { group, mats, t: 0 }
  }

  // ---- names
  const box = $('labels')
  const RANK = { you: 0, lead: 1, project: 2, session: 3, helper: 6 }
  function nameTag(n) { // made the first time a name is needed: a big globe has thousands
    n.el = document.createElement('div')
    n.el.className = 'lb ' + n.kind + (n === picked ? ' picked' : '')
    n.el.textContent = n.name
    if (n.kind === 'project') n.el.style.color = colorOf(n)
    box.append(n.el)
    n.w = n.el.offsetWidth; n.h = n.el.offsetHeight
  }
  function rename(n, name) { if (n.name === name) return; n.name = name; if (n.el) { n.el.textContent = name; n.w = n.el.offsetWidth } dispatchEvent(new Event('renamed')) }
  await document.fonts?.ready
  const byRank = [...nodes].sort((a, b) => RANK[a.kind] - RANK[b.kind])

  let picked = null, hover = null, W = 1, H = 1
  const tmp = V(), cdir = V()
  function project(n) {
    tmp.copy(n.pos).project(camera)
    n.sx = (tmp.x + 1) / 2 * W; n.sy = (1 - tmp.y) / 2 * H
    n.front = n.dir.dot(cdir) > R / camera.position.length() - 0.12 || n === you || n.kind === 'lead'
    n.z = camera.position.distanceTo(n.pos)
    n.pr = Math.min(30, Math.max(SIZE[n.kind] > 3 ? 3.4 : 1.6, SIZE[n.kind] * 330 / n.z)) / 2 * U.px.value / renderer.getPixelRatio()
  }
  let keepOut = [] // names stay clear of the buttons and the feed
  const measure = () => { keepOut = [...document.querySelectorAll('#find > button, #find > a, #live, #hint:not(.gone), #note')].map((e) => { const b = e.getBoundingClientRect(); return [b.left - 6, b.top - 4, b.right + 6, b.bottom + 4] }) }
  setInterval(measure, 1000)
  measure()
  const total2 = nodes.length
  function labels() {
    const dist = camera.position.length(), used = keepOut.slice()
    const edge = W > 760 && side() ? W - 478 : W, now = performance.now()
    const near = new Set(picked ? Panel.chain(picked) : [])
    const first = [hover, picked, ...nodes.filter((n) => n.named > now)].filter(Boolean)
    if (few) for (const n of projects) if (n.front) used.push([n.sx - n.pr - 3, n.sy - n.pr - 3, n.sx + n.pr + 3, n.sy + n.pr + 3]) // a long title must not cover a project's dot
    for (const n of new Set([...first, ...byRank])) {
      const want = SHARE ? n.kind === 'you' || n.kind === 'project' : n === hover || near.has(n) || n.kind === 'you' || n.kind === 'lead' || n.kind === 'project' || n.named > now ||
        (n.kind === 'session' && (few || dist < 250)) || (n.kind === 'helper' && (total2 < 14 || (dist < 185 && n.z < 95)))
      let on = want && n.front && n.sx > 4 && n.sx < edge && n.sy > 0 && n.sy < H
      if (on && !n.el) nameTag(n)
      if (on) {
        const gap = n.pr + 7, y = n.sy - n.h / 2
        const spots = [[n.sx + gap, y], [n.sx - gap - n.w, y], [n.sx - n.w / 2, n.sy + gap - 2], [n.sx - n.w / 2, n.sy - gap - n.h + 2]]
        if (n.spot) spots.unshift(spots[n.spot]) // stay on the same side while spinning, so names don't jump
        const hit = ([x, yy]) => x < 4 || x + n.w > edge - 4 || used.some((u) => x < u[2] && x + n.w > u[0] && yy < u[3] && yy + n.h > u[1])
        let k = spots.findIndex((s) => !hit(s))
        if (k < 0 && n === hover) k = 0
        on = k >= 0
        if (on) {
          const [x, yy] = spots[k]
          n.spot = n.spot ? (k === 0 ? n.spot : k - 1) : k
          used.push([x - 5, yy - 2, x + n.w + 5, yy + n.h + 2])
          n.lx = x; n.ly = yy
          n.el.style.transform = `translate(${x.toFixed(1)}px,${yy.toFixed(1)}px)`
        }
      }
      if (n.el && on !== !!n.shown) { n.el.classList.toggle('on', on); n.shown = on }
    }
  }

  // ---- flying
  let fly = null, follow = null, shift = 0, crown = 1 // crown: room above the globe for him and the Lead
  function flyTo(sph, ms) {
    const from = new THREE.Spherical().setFromVector3(camera.position)
    let dt = sph.theta - from.theta
    dt = Math.atan2(Math.sin(dt), Math.cos(dt))
    const far = Math.abs(dt) + Math.abs(sph.phi - from.phi)
    // kill leftover spin, so the flight starts from rest
    controls.enableDamping = false; controls.update(); controls.enableDamping = true
    fly = { from, dt, dphi: sph.phi - from.phi, dr: sph.radius - from.radius, t: 0, ms: calm ? 1 : ms || 1500 + far * 420, bump: Math.min(70, far * 26) }
    controls.enabled = false
  }
  // stand further back when the globe has less width
  const homeRadius = () => HOME.radius * Math.max(1, (H * 0.92) / (W > 760 && side() ? W - 470 : W))
  function viewOf(n) {
    const s = new THREE.Spherical().setFromVector3(n.pos)
    if (n === you || n.kind === 'lead') return new THREE.Spherical(n === you ? 400 : 330, 0.95, new THREE.Spherical().setFromVector3(camera.position).theta)
    return new THREE.Spherical(n.kind === 'project' ? 250 : n.kind === 'helper' ? 190 : 222, Math.min(2.5, s.phi + 0.06), s.theta)
  }
  const panel = $('panel')
  let hideTimer, sharing = false, whole = false // whole: a panel is open but the camera hasn't moved in
  const side = () => picked || sharing
  function select(id, event, stay) {
    const n = id && G.byId.get(id)
    if (!n?.pos) return close()
    if (sharing) return
    picked?.el?.classList.remove('picked')
    picked = n; whole = !!stay
    n.el?.classList.add('picked')
    document.documentElement.style.setProperty('--c', colorOf(n))
    event ? Panel.renderEvent(event) : Panel.render(n)
    touched = performance.now()
    clearTimeout(hideTimer)
    panel.hidden = false
    panel.scrollTop = 0
    panel.offsetWidth // lets the slide-in start from the hidden position
    panel.classList.add('open')
    controls.autoRotate = false
    const lit = new Set(Panel.chain(n)), mine = (x) => lit.has(x) || x.parent === n.id
    nodes.forEach((x) => { hiP.array[x.i] = mine(x) ? 1 : 0 })
    hiP.needsUpdate = true
    for (let i = 0; i < segs.own.length; i++) { const [a, b] = lineOwners[segs.own[i]]; hiL.array[i] = a === n || b === n ? 1 : 0 }
    hiL.needsUpdate = true
    drawTrail(n)
    flyTo(stay ? new THREE.Spherical(homeRadius(), HOME.phi, HOME.theta) : viewOf(n))
    toggleFind(false)
    hint()
  }
  function close(home) {
    if (sharing) return
    hover = null
    touched = 0
    if (picked) { picked.el?.classList.remove('picked'); picked = null }
    panel.classList.remove('open')
    clearTimeout(hideTimer)
    hideTimer = setTimeout(() => { panel.hidden = true }, 750)
    drawTrail(null)
    if (home) flyTo(new THREE.Spherical(homeRadius(), HOME.phi, new THREE.Spherical().setFromVector3(camera.position).theta))
  }
  Panel.setup(G, colorOf, select, get)
  let touched = 0

  // ---- input
  const hint = () => $('hint').classList.add('gone')
  let down = null
  const now = () => performance.now()
  function hitTest(e) {
    // a name is drawn on top of the dots, so a click on it opens that one
    const named = nodes.find((n) => n.shown && e.clientX > n.lx && e.clientX < n.lx + n.w && e.clientY > n.ly && e.clientY < n.ly + n.h)
    if (named) return named
    let best = null, score = 1
    for (const n of nodes) {
      if (!n.front) continue
      const r = Math.max(n.pr + 4, n.kind === 'helper' ? 6 : 13), s = Math.hypot(n.sx - e.clientX, n.sy - e.clientY) / r
      if (s < score) { score = s; best = n }
    }
    return best
  }
  // his hand always wins: a drag, scroll or pinch ends a flight, and a pinch never zooms the page itself
  const takeOver = () => { if (fly) { fly = null; controls.enabled = true } }
  canvas.addEventListener('pointerdown', takeOver, { capture: true })
  canvas.addEventListener('wheel', takeOver, { capture: true, passive: true })
  addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault() }, { passive: false })
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: false }; canvas.classList.add('drag') })
  canvas.addEventListener('pointermove', (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down.moved = true; controls.autoRotate = false; touched = now(); hint() }
    hover = down ? null : hitTest(e)
    canvas.classList.toggle('over', !!hover)
  })
  canvas.addEventListener('pointerleave', () => { hover = null })
  addEventListener('pointerup', (e) => {
    canvas.classList.remove('drag')
    if (down && !down.moved && e.target === canvas) { const n = hitTest(e); if (n) select(n.id); else if (picked) close() }
    down = null
  })
  canvas.addEventListener('wheel', () => { controls.autoRotate = false; touched = now(); hint() }, { passive: true })
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('find-list').hidden) toggleFind(false); else if (picked) close(true) } })
  $('panel-close').onclick = () => { if (sharing) { sharing = false; $('share-again').hidden = false; picked = you } close(true) }
  $('reset').onclick = () => { close(true); controls.autoRotate = !calm }

  // the same agents as a plain list, for keyboards and for finding one quickly
  const list = $('find-list')
  const item = (n, deep) => { const li = document.createElement('li'), b = document.createElement('button'), d = document.createElement('i'); d.className = 'dot'; d.style.setProperty('--d', colorOf(n)); b.className = deep ? 'deep' : ''; b.append(d, n.name); b.onclick = () => select(n.id); li.append(b); list.append(li) }
  function listAll() {
    list.replaceChildren()
    for (const n of G.nodes) if (n.kind === 'you' || n.kind === 'lead') item(n)
    const by = new Map()
    for (const n of G.nodes) if (n.kind === 'session') (by.get(n.project) || by.set(n.project, []).get(n.project)).push(n)
    for (const p of projects) { item(p); for (const n of (by.get(p.id) || []).slice(0, SHARE ? 0 : 30)) item(n, true) }
  }
  listAll()
  function toggleFind(open) { list.hidden = !open; $('find-open').setAttribute('aria-expanded', open) }
  $('find-open').onclick = () => toggleFind(list.hidden)

  // ---- frame
  function resize() {
    W = innerWidth; H = innerHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(W, H, false)
    camera.aspect = W / H
    camera.fov = W < H ? 58 : 38
    U.px.value = renderer.getPixelRatio() * (H / 900) * 0.9
    camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()
  let before = performance.now()
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - before) / 1000)
    before = now
    if (!calm) U.time.value += dt
    if (fly) {
      fly.t = Math.min(1, fly.t + (dt * 1000) / fly.ms)
      const k = ease(fly.t)
      camera.position.setFromSpherical(new THREE.Spherical(fly.from.radius + fly.dr * k + Math.sin(Math.PI * k) * fly.bump, fly.from.phi + fly.dphi * k, fly.from.theta + fly.dt * k))
      camera.lookAt(0, 0, 0)
      if (fly.t === 1) { fly = null; controls.enabled = true }
    } else {
      // when he isn't steering, the globe turns calmly toward whoever is active
      if (!calm && !picked && !down && performance.now() - touched > 20_000 || (touched === 0 && !picked && !calm && !down)) {
        controls.autoRotate = !follow
        if (projects.length < 7) { const off = Math.atan2(Math.sin(controls.getAzimuthalAngle() - HOME.theta), Math.cos(controls.getAzimuthalAngle() - HOME.theta)); if (Math.abs(off) > 0.45) controls.autoRotateSpeed = 0.28 * Math.sign(off) } // sway, so a few projects stay in view
        if (follow) {
          const at = new THREE.Spherical().setFromVector3(camera.position), d = Math.atan2(Math.sin(follow.theta - at.theta), Math.cos(follow.theta - at.theta))
          follow.v += (THREE.MathUtils.clamp(d * 0.9, -0.42, 0.42) - follow.v) * Math.min(1, dt * 1.6)
          at.theta += follow.v * dt
          camera.position.setFromSpherical(at)
          if (Math.abs(d) < 0.02 && Math.abs(follow.v) < 0.02 || performance.now() > follow.until) follow = null
        }
      }
      controls.rotateSpeed = 0.62 * smooth(80, 420, camera.position.length()) + 0.06 // slower when close, so the surface follows the hand
      controls.update()
    }
    const s = 1 - Math.exp(-dt * 3.4)
    shift += ((side() ? 1 : 0) - shift) * s
    crown += ((!picked || whole || picked === you || picked.kind === 'lead' ? 1 : 0) - crown) * s
    U.focus.value += ((picked ? 1 : 0) - U.focus.value) * s
    if (W > 760) camera.setViewOffset(W, H, shift * 235, crown * H * -0.055, W, H)
    else camera.setViewOffset(W, H, 0, shift * H * 0.29, W, H)
    if (trail) {
      trail.t += dt
      trail.mats.forEach((m, i) => { m.uniforms.p.value = calm ? 1 : ease(Math.min(1, Math.max(0, (trail.t - 0.35 - i * 0.62) / 0.85))) })
    }
    moveThings(dt)
    camera.updateMatrixWorld()
    cdir.copy(camera.position).normalize()
    for (const n of nodes) project(n)
    labels()
    renderer.render(scene, camera)
  })
  const nameFor = (n, ms) => { if (n) n.named = Math.max(n.named || 0, performance.now() + ms) }
  startLive({
    G, colorOf, GOLD, calm, select, addNode, rename, comet, ripple, nameFor, get, step: (n) => step(n, U.time.value), share: SHARE,
    heat: (n, x) => { if (n?.pos) n.heat = Math.min(1.4, n.heat + x) },
    turnTo: (n) => { if (n?.pos && n !== you && n.kind !== 'lead') follow = { theta: new THREE.Spherical().setFromVector3(n.pos).theta - 0.25, v: follow?.v || 0, until: performance.now() + 14_000 } },
  })
  // with only a few chats there's room to show what a click does: open the newest one, with the whole globe still in view
  if (tiny && !SHARE && nodes.length > 1 && W > 1000) setTimeout(() => { if (!picked && !touched && !down) select(nodes.filter((n) => n.kind === 'session').reduce((a, b) => (b.at > a.at ? b : a)).id, null, true) }, 1400)
  if (SHARE && nodes.length > 1) {
    // the exact picture that gets saved: drawn from this page's data, which is already anonymous
    const shoot = (w, h) => {
      const cam = new THREE.PerspectiveCamera(38, w / h, 1, 2000), at = new THREE.Spherical().setFromVector3(camera.position)
      cam.position.setFromSpherical(new THREE.Spherical(few ? 372 : 400, at.phi, at.theta)); cam.lookAt(0, 6, 0); cam.updateMatrixWorld()
      const px = U.px.value, dim = U.focus.value, out = document.createElement('canvas')
      out.width = w; out.height = h
      renderer.setPixelRatio(2); renderer.setSize(w, h, false)
      U.px.value = 2 * (h / 900) * 0.95; U.focus.value = 0
      renderer.render(scene, cam)
      const ctx = out.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(canvas, 0, 0, w, h)
      U.focus.value = dim; U.px.value = px
      resize()
      renderer.render(scene, camera)
      const cdir = cam.position.clone().normalize(), p = V()
      const spots = [you, ...projects].map((n) => { p.copy(n.pos).project(cam); return { n, color: colorOf(n), x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h, front: n === you || n.dir.dot(cdir) > R / cam.position.length() - 0.16 } })
      return { out, ctx, spots }
    }
    const openShare = () => { if (picked) close(); clearTimeout(hideTimer); sharing = true; $('share-again').hidden = true; panel.hidden = false; panel.offsetWidth; panel.classList.add('open'); redraw?.reopen(); flyTo(new THREE.Spherical(homeRadius(), HOME.phi, new THREE.Spherical().setFromVector3(camera.position).theta), 900) }
    let redraw = null
    const again = document.createElement('button')
    again.id = 'share-again'; again.textContent = 'Make the picture'; again.hidden = true; again.onclick = openShare
    $('reset').after(again)
    redraw = startShare({ projects, you, count: { swarm: projects.length, session: total('session') + total('lead'), subagent: total('helper') }, rename, shoot })
    controls.addEventListener('end', () => setTimeout(redraw, 500))
    openShare()
    setTimeout(redraw, 1100)
  }
}
