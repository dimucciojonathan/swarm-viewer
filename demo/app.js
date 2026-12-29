// Three globes of agents and the incidents METR documented on them.
// Incidents, numbers, roles and quotes come from the report. Every position, size and connection here is made up.
import * as THREE from './three/three.module.js'
import { OrbitControls } from './three/OrbitControls.js'
import { INCIDENTS, THEMES, PLACES, REPORT } from './incidents.js'

THREE.ColorManagement.enabled = false // the shaders write screen colors directly
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const $ = (id) => document.getElementById(id)
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const GOLD = '#ffd28a', WHITE = '#ffffff'
// the same made-up layout every time
let seed = 1007
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
const spot = (lon, lat) => V(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon))
const frame = (d) => { const e = V(0, 1, 0.001).cross(d).normalize(); return [e, d.clone().cross(e)] }
const around = (c, x, y) => { const [e, n] = frame(c), a = Math.hypot(x, y) || 1e-6; return c.clone().multiplyScalar(Math.cos(a)).addScaledVector(e, (Math.sin(a) * x) / a).addScaledVector(n, (Math.sin(a) * y) / a) }

// ---- the three worlds
const worlds = {
  metr: { name: PLACES.metr, sub: '1,007 agent teams METR ran to investigate. They went wrong too.', R: 100, at: V(112, -34, 60), face: 0.42, color: '#9fb4cc' },
  anthropic: { name: PLACES.anthropic, sub: 'METR saw about 50,000 agent teams an hour. People rarely read their messages.', R: 178, at: V(-176, 0, -150), face: 0.5, color: '#b9a6a0' },
  test: { name: PLACES.test, sub: 'One reached real websites.', R: 46, at: V(268, 124, -150), face: -0.3, color: '#8fd0ff' },
}
const GROUPS = [['Researcher A', '#ff8d6e', 0.2, -0.12], ['Researcher B', '#62aefc', 0.2 + Math.PI / 2, -0.12], ['Researcher C', '#45cdb4', 0.2 + Math.PI, -0.12], ['Researcher D', '#f283c8', 0.2 + Math.PI * 1.5, -0.12], ['Shared', '#a994ff', 0, 1.42]]
  .map(([name, color, lon, lat]) => ({ kind: 'group', name, color, dir: spot(lon, lat), list: [], shared: name === 'Shared' }))
const tall = innerWidth <= 760 && innerHeight > innerWidth // a phone stacks the three
if (tall) { worlds.anthropic.at = V(0, 70, -150); worlds.metr.at = V(46, -190, 40); worlds.test.at = V(-150, -170, -60) }
for (const [id, w] of Object.entries(worlds)) Object.assign(w, { id, kind: 'world', dots: [], pins: [], U: { dim: { value: 1 } } })
const W1 = worlds.metr, W2 = worlds.anthropic, W3 = worlds.test
const put = (w, n) => { n.w = w; n.lift = n.lift || 1; n.pos = n.dir.clone().multiplyScalar(w.R * n.lift).add(w.at); return n }
GROUPS.forEach((g, gi) => { // 1,007 in all; the split isn't published, so it's even
  put(W1, Object.assign(g, { lift: g.shared ? 1.2 : 1.34 }))
  for (let i = 0; i < Math.floor(1007 / 5) + (gi < 1007 % 5 ? 1 : 0); i++) {
    const a = rnd() * Math.PI * 2, r = Math.min(0.95, Math.abs(gauss()) * 0.36 + 0.03), k = Math.pow(rnd(), 3.2)
    const n = put(W1, { kind: 'dot', dir: around(g.dir, Math.cos(a) * r, Math.sin(a) * r), lift: 1.005 + rnd() * 0.03, color: g.color, size: 1.9 + k * 5, k, group: g, name: `Agent team ${W1.dots.length + 1}` })
    g.list.push(n); W1.dots.push(n)
  }
})
{ // Anthropic's: 5,000 dots for about 50,000, gathered in made-up knots
  const knots = Array.from({ length: 90 }, () => ({ dir: spot(rnd() * Math.PI * 2, Math.asin(2 * rnd() - 1)), s: 0.05 + rnd() * 0.13, c: ['#e8a07e', '#b9a7ff', '#7fb8ea', '#8fcdb8', '#d9b77c', '#d79ac0'][Math.floor(rnd() * 6)] }))
  for (let i = 0; i < 5000; i++) {
    const o = knots[Math.floor(Math.pow(rnd(), 1.4) * knots.length)], loose = rnd() < 0.3, k = Math.pow(rnd(), 5)
    const dir = loose ? spot(rnd() * Math.PI * 2, Math.asin(2 * rnd() - 1)) : around(o.dir, gauss() * o.s, gauss() * o.s)
    W2.dots.push(put(W2, { kind: 'dot', dir, lift: 1 + rnd() * 0.02, color: loose ? '#8291a5' : o.c, size: 1.9 + k * 5, k, knot: loose ? -1 : o, name: 'About ten agent teams' }))
  }
  for (let i = 0; i < 30; i++) W3.dots.push(put(W3, { kind: 'dot', dir: spot(i * 2.39996, Math.asin(1 - (2 * (i + 0.5)) / 30)), color: '#8fd0ff', size: 2.2, k: 0.3, name: 'An agent in a test' }))
}
// Incidents stand on their world but in nobody's group, because METR doesn't say whose agents they were.
{
  const q = Math.PI / 4, seats = [[0.2 + q, 0.4], [0.2 - q, 0.3], [0.2 + q, -0.52], [0.2, 0.52], [0.2 - q, -0.5], [0.2 + 3 * q, 0.34], [0.2 + 5 * q, 0.32], [0.2 + 3 * q, -0.45]]
  for (const [id, w] of Object.entries(worlds)) {
    const list = INCIDENTS.filter((c) => c.place === id)
    const order = id === 'anthropic' ? [...list].sort((a, b) => Object.keys(THEMES).indexOf(a.theme) - Object.keys(THEMES).indexOf(b.theme)) : list
    // Anthropic's 21 all face the visitor, theme by theme around the middle
    const face = order.map((_, i) => [Math.sqrt((i + 0.6) / order.length) * 0.98, i * 2.39996]).map(([d, a]) => [d * Math.cos(a), d * Math.sin(a), Math.atan2(Math.sin(a), Math.cos(a))]).sort((a, b) => a[2] - b[2]).map(([x, y]) => { const v = around(spot(0.5, 0.12), x, y * 0.92); return [Math.atan2(v.x, v.z), Math.asin(v.y)] })
    order.forEach((c, i) => {
      const s = id === 'metr' ? seats[i] : id === 'test' ? [[-0.65, 0.35], [-0.05, -0.35], [0.35, 0.5]][i] : face[i]
      w.pins.push(put(w, { kind: 'pin', name: c.title, inc: c, dir: spot(...s), lift: id === 'test' ? 1.12 : 1.05, color: THEMES[c.theme][1], size: 11 }))
      c.pin = w.pins.at(-1)
    })
  }
}

// ---- scene
const canvas = $('globe')
let renderer
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }) } catch (e) { document.body.append(Object.assign(el('p', '', 'This page needs 3D graphics (WebGL), which this browser has turned off.'), { id: 'oops' })); throw e }
renderer.setClearColor('#0a0f16')
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 1, 4000), controls = new OrbitControls(camera, canvas)
Object.assign(controls, { enableDamping: true, dampingFactor: 0.045, enablePan: false, zoomSpeed: 0.55, minPolarAngle: 0.18, maxPolarAngle: 2.8, autoRotateSpeed: 0 })
const U = { quiet: { value: 1 }, time: { value: 0 }, px: { value: 1 }, focus: { value: 0 }, grow: { value: calm ? 9 : 0 } }
// things on a globe's far side fade, so the front reads clearly
const FADE = `float facing(vec3 p){ vec3 c = (modelMatrix * vec4(0.,0.,0.,1.)).xyz, w = (modelMatrix * vec4(p,1.)).xyz; return smoothstep(-.42, .12, dot(normalize(w - c), normalize(cameraPosition - w))); }`
const mat = (uniforms, vertexShader, fragmentShader, blending = THREE.AdditiveBlending) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending })
const attr = (g, o) => { for (const [k, d] of Object.entries(o)) g.setAttribute(k, new THREE.BufferAttribute(d instanceof Float32Array ? d : new Float32Array(d), k === 'position' || k === 'color' ? 3 : 1)); return g }
function curve(a, b, lift) { // over the surface, around the origin
  const ra = a.length(), rb = b.length(), da = a.clone().normalize(), db = b.clone().normalize(), ang = Math.max(1e-4, da.angleTo(db)), s = Math.sin(ang)
  return (t) => da.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(db, Math.sin(t * ang) / s).multiplyScalar(ra + (rb - ra) * t + Math.sin(Math.PI * t) * lift * ang * ra)
}
const c1 = new THREE.Color(), c2 = new THREE.Color(), c3 = new THREE.Color()
for (const w of Object.values(worlds)) {
  const g = (w.group = new THREE.Group()), UU = { ...U, ...w.U }
  g.position.copy(w.at); scene.add(g)
  // surface: a faint skin of dots and a soft edge
  const n = Math.round(1700 + w.R * 26), p = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; p.set([Math.cos(a) * r * w.R * 0.985, y * w.R * 0.985, Math.sin(a) * r * w.R * 0.985], i * 3) }
  const skin = new THREE.Points(attr(new THREE.BufferGeometry(), { position: p }), mat(UU, `uniform float px, dim; varying float a; ${FADE} void main(){ vec4 m = modelViewMatrix * vec4(position,1.); a = dim * (.06 + .5 * facing(position)); gl_PointSize = px * clamp(620. / -m.z, 1.4, 3.2); gl_Position = projectionMatrix * m; }`,
    `varying float a; void main(){ if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(.42,.53,.66, a); }`, THREE.NormalBlending))
  const tint = new THREE.Color(w.color)
  g.add(new THREE.Mesh(new THREE.SphereGeometry(w.R, 96, 64), mat({ ...UU, tint: { value: tint } }, `varying vec3 n, v; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); v = normalize(-m.xyz); gl_Position = projectionMatrix * m; }`,
    `uniform vec3 tint; uniform float dim; varying vec3 n, v; void main(){ float f = pow(1. - max(dot(n, v), 0.), 3.); gl_FragColor = vec4(mix(vec3(.035,.055,.08), tint * .62 * dim, f), (.94 - .3 * f) * dim); }`, THREE.NormalBlending)))
  g.add(skin)
  // made-up connections
  const L = { position: [], color: [], a: [], t: [] }
  const line = (a, b, alpha, lift, steps) => { const f = curve(a.pos.clone().sub(w.at), b.pos.clone().sub(w.at), lift); c1.set(a.color); c2.set(b.color); let p0 = f(0); for (let i = 1; i <= steps; i++) { const q = f(i / steps); for (const [v, t] of [[p0, (i - 1) / steps], [q, i / steps]]) { L.position.push(v.x, v.y, v.z); c3.copy(c1).lerp(c2, t); L.color.push(c3.r, c3.g, c3.b); L.a.push(alpha); L.t.push(t) } p0 = q } }
  const pick = (list) => { for (;;) { const e = list[Math.floor(rnd() * list.length)]; if (rnd() < 0.07 + e.k) return e } }
  if (w === W1) {
    for (let i = 0; i < 6500; i++) { const o = GROUPS[Math.floor(rnd() * 5)], a = pick(o.list), k = rnd(), b = pick(k < 0.74 ? o.list : k < 0.9 ? GROUPS[4].list : w.dots); if (a !== b) { const far = a.dir.angleTo(b.dir) > 0.9; line(a, b, far ? 0.06 : 0.1, 0.1 + rnd() * 0.1, far ? 22 : 8) } }
    for (const o of GROUPS) if (!o.shared) for (const e of o.list) line({ ...o, color: GOLD }, e, 0.12, 0.12, 12)
  } else if (w === W2) for (let i = 0; i < 4200; i++) { const a = pick(w.dots), near = rnd() < 0.8; let b = pick(w.dots); if (near) for (let j = 0; j < 40 && (b.knot !== a.knot || b === a); j++) b = w.dots[Math.floor(rnd() * w.dots.length)]; const ang = a.dir.angleTo(b.dir); if (a !== b && ang < 1.5) line(a, b, ang > 0.5 ? 0.09 : 0.24, 0.12, ang > 0.5 ? 16 : 5) }
  g.add(new THREE.LineSegments(attr(new THREE.BufferGeometry(), L), mat(UU, `attribute vec3 color; attribute float a, t; varying vec3 c; varying float va, vt; uniform float focus, dim; ${FADE} void main(){ c = color; vt = t; va = dim * a * (.05 + .95 * facing(position)) * mix(1., .4, focus); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    `uniform float grow; varying vec3 c; varying float va, vt; void main(){ if (vt > (grow - .9) * .7) discard; gl_FragColor = vec4(c, va); }`)))
  // agents, people and incidents
  const all = (w.nodes = [...w.dots, ...w.pins, ...(w === W1 ? GROUPS.filter((o) => !o.shared) : [])]), N = all.length
  const B = { position: new Float32Array(N * 3), color: new Float32Array(N * 3), size: new Float32Array(N), glow: new Float32Array(N), born: new Float32Array(N), pin: new Float32Array(N) }
  all.forEach((o, i) => {
    o.i = i; c1.set(o.kind === 'group' ? GOLD : o.color)
    B.position.set(o.pos.clone().sub(w.at).toArray(), i * 3); B.color.set([c1.r, c1.g, c1.b], i * 3); B.size[i] = o.kind === 'group' ? 11 : o.size
    B.pin[i] = o.kind === 'pin' ? 1 : 0; B.born[i] = o.kind === 'pin' ? 1.8 : o.group ? o.group.dir.angleTo(o.dir) * 1.2 + rnd() * 0.4 : rnd() * 1.4
  })
  w.geo = attr(new THREE.BufferGeometry(), B); w.glow = new Float32Array(N)
  g.add(new THREE.Points(w.geo, mat(UU, `attribute vec3 color; attribute float size, glow, born, pin; varying vec3 c; varying float a, g, k; uniform float px, focus, grow, dim, time, quiet; ${FADE}
      void main(){ vec4 m = modelViewMatrix * vec4(position,1.); c = color; k = pin; g = glow + pin * (.7 + .3 * sin(time * 1.6 + position.x)) * (1. - focus); float b = smoothstep(0., .8, grow - born);
        a = b * dim * (.12 + .88 * facing(position)) * mix(1., mix(.42 * quiet, .05, pin), focus * (1. - min(glow, 1.))); gl_PointSize = px * 5. * b * clamp(size * (1. + .5 * min(glow, 1.) * (1. - pin)) * 330. / -m.z, 1.2, 30.); gl_Position = projectionMatrix * m; }`,
    `varying vec3 c; varying float a, g, k; void main(){ float d = length(gl_PointCoord - .5) * 10.; if (d > 5.) discard; float w = fwidth(d);
        float core = 1. - smoothstep(1. - w, 1. + w, d); float ring = k * (1. - smoothstep(.16, .16 + w * 1.6, abs(d - 2.3))) * .85; float halo = ring + exp(-d * d * .55) * .14 + g * (exp(-d * d * .22) * .5 + exp(-d * 1.1) * .28) * smoothstep(5., 3., d);
        float o = max(core, halo) * a; if (o < .003) discard; gl_FragColor = vec4(mix(c, vec3(1.), .4 * core * (1. - smoothstep(0., .9, d))), o); }`)))
}

// ---- the stage: the few actors of one incident (or the roles in one ensemble), floating just above the surface
const SPAN = 25, LINES = 10, SEG = 28, TAIL = 70, FLY = 16, ROOM = 24
const stage = { actors: [], links: [], comets: [], rings: [], waves: null }
const lineGeo = attr(new THREE.BufferGeometry(), { position: new Float32Array(LINES * SEG * 6), color: new Float32Array(LINES * SEG * 6), a: new Float32Array(LINES * SEG * 2) })
const moteGeo = attr(new THREE.BufferGeometry(), { position: new Float32Array(FLY * TAIL * 3), color: new Float32Array(FLY * TAIL * 3), a: new Float32Array(FLY * TAIL) })
const manGeo = attr(new THREE.BufferGeometry(), { position: new Float32Array(ROOM * 3), color: new Float32Array(ROOM * 3), a: new Float32Array(ROOM), size: new Float32Array(ROOM), shape: new Float32Array(ROOM), glow: new Float32Array(ROOM) })
const ringGeo = attr(new THREE.BufferGeometry(), { position: new Float32Array(ROOM * 3), color: new Float32Array(ROOM * 3), a: new Float32Array(ROOM) })
const add = (Type, geo, v, f) => { const o = new Type(geo, mat(U, v, f)); o.frustumCulled = false; o.renderOrder = 40; scene.add(o) }
add(THREE.LineSegments, lineGeo, `attribute vec3 color; attribute float a; varying vec4 c; void main(){ c = vec4(color, a); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`, `varying vec4 c; void main(){ gl_FragColor = c; }`)
add(THREE.Points, moteGeo, `attribute vec3 color; attribute float a; varying vec3 c; varying float o; uniform float px; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); c = color; o = a; gl_PointSize = a <= 0. ? 0. : px * clamp((2.4 + 6. * a) * 330. / -m.z, 2., 46.); gl_Position = projectionMatrix * m; }`,
  `varying vec3 c; varying float o; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float k = exp(-d * d * 5.); gl_FragColor = vec4(mix(c, vec3(1.), k * o * .6), k * o); }`)
// round for agents, a ring inside for people, square for things
add(THREE.Points, manGeo, `attribute vec3 color; attribute float a, size, shape, glow; varying vec3 c; varying float o, s, g; uniform float px; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); c = color; o = a; s = shape; g = glow; gl_PointSize = px * 5. * clamp(size * 330. / -m.z, 2., 26.); gl_Position = projectionMatrix * m; }`,
  `varying vec3 c; varying float o, s, g; void main(){ vec2 p = (gl_PointCoord - .5) * 10.; float r = length(p), d = s > 1.5 ? max(abs(p.x), abs(p.y)) * 1.12 : r; if (r > 5.) discard; float w = fwidth(r);
    float core = 1. - smoothstep(1. - w, 1. + w, d); if (s > .5) core *= 1. - .85 * (1. - smoothstep(.5 - w, .5 + w, d)); float halo = (.18 + g * .55) * exp(-r * r * .22) * smoothstep(5., 3., r); float k = max(core, halo) * o; if (k < .003) discard; gl_FragColor = vec4(mix(c, vec3(1.), .25 * core), k); }`)
add(THREE.Points, ringGeo, `attribute vec3 color; attribute float a; varying vec3 c; varying float g; uniform float px; void main(){ vec4 m = modelViewMatrix * vec4(position,1.); c = color; g = a; gl_PointSize = a <= 0. ? 0. : px * clamp((9. + 22. * (1. - pow(1. - a, 2.2))) * 330. / -m.z, 4., 190.); gl_Position = projectionMatrix * m; }`,
  `varying vec3 c; varying float g; void main(){ float d = length(gl_PointCoord - .5) * 2.; float w = fwidth(d) * 1.4; float k = smoothstep(w * 1.6, 0., abs(d - .92)); if (k * (1. - g) < .004) discard; gl_FragColor = vec4(c, k * pow(1. - g, 1.4) * .9); }`)

const TINT = { person: GOLD, ensemble: '#dfe8f2', subagent: '#a9c9ee', checker: '#45cdb4', thing: '#8c9aab' }
const SIZE = { person: 7.5, ensemble: 7.5, subagent: 6, checker: 5, thing: 6 }
function setStage(anchor, actors, small) {
  const w = anchor.w, [e, n] = frame(anchor.dir), base = anchor.dir.clone().multiplyScalar(w.R * 1.03 + 9).add(w.at), k = SPAN * (small || 1)
  const span = W > 760 ? 1 : 0.62
  clearStage()
  for (const [id, [name, kind, x, y]] of Object.entries(actors)) {
    const o = { id, name, kind, color: TINT[kind], pos: base.clone().addScaledVector(e, x * k * span).addScaledVector(n, y * k), a: 0, heat: 0, cls: small ? 'role' : 'actor' }
    tag(o); stage.actors.push(o)
  }
}
function clearStage() { for (const o of stage.actors) { const x = o.el; x.classList.remove('on'); setTimeout(() => x.remove(), 400) } Object.assign(stage, { actors: [], links: [], comets: [], rings: [], waves: null }); for (const w of Object.values(worlds)) w.glow.fill(0) }
const actor = (id) => stage.actors.find((o) => o.id === id)
const arc = (a, b) => { const mid = a.clone().add(b).multiplyScalar(0.5), up = mid.clone().sub(state.pin?.w.at || W1.at).normalize().multiplyScalar(a.distanceTo(b) * 0.16); return (t) => a.clone().lerp(b, t).addScaledVector(up, Math.sin(Math.PI * t)) }
function link(a, b, soft) { let l = stage.links.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a)); if (!l && stage.links.length < LINES) stage.links.push((l = { a, b, f: arc(a.pos, b.pos), t: 0, soft })); return l }
const ripple = (pos, color) => stage.rings.length < ROOM && stage.rings.push({ pos, color, t: 0 })
const send = (f, color, land, stop = 1, ms = 1500, wait = 0) => stage.comets.length < FLY && stage.comets.push({ f, color, land, stop, ms, t: -wait })
let loop = 0 // a step's motion repeats gently while it stays on screen
function act(step, again) {
  const [, move, from, to, , o = {}] = step, a = actor(from), b = to && actor(to), color = THEMES[state.pin.inc.theme][1]
  if (!a) return
  a.heat = 1
  loop = 0
  if (move === 'none') return
  if (move === 'think' || calm) { ripple(a.pos, color); if (b) { link(a, b); b.heat = 1 } if (!o.n) return }
  if (move === 'say') { link(a, b); send(arc(a.pos, b.pos), color, () => { ripple(b.pos, color); b.heat = 1 }) }
  if (move === 'held' || move === 'stop') { link(a, b, true); send(arc(a.pos, b.pos), move === 'stop' ? '#ff7a6b' : color, (p) => ripple(p, move === 'stop' ? '#ff7a6b' : '#8c9aab'), move === 'stop' ? 0.8 : 0.5) }
  if (move === 'wave' && !again) {
    const w = state.pin.w, n = Math.max(6, w === W2 ? Math.round(o.n / 10) : o.n), at = a.pos.clone().sub(w.at).normalize()
    const near = w.dots.map((d) => [d.dir.angleTo(at) * (0.45 + ((d.i * 0.618) % 1)), d]).sort((x, y) => x[0] - y[0]).slice(0, n)
    const far = near.at(-1)[0] || 1
    w.glow.fill(0)
    stage.waves = { w, t: 0, list: near.map(([s, d]) => [calm ? 0 : 0.7 + (s / far) * 3.6, d.i]) }
    if (!calm) for (const [s, d] of near.slice(0, FLY - 2)) send(arc(a.pos, d.pos), color, () => ripple(d.pos, color), 1, 1200 + s * 900, (s / far) * 0.5)
  }
}
const waveColor = V()
function moveStage(dt) {
  let P = lineGeo.attributes
  for (let i = 0; i < LINES; i++) {
    const l = stage.links[i]
    if (l) { l.t = Math.min(1, l.t + dt / 0.9); c1.set(l.a.color); c2.set(l.b.color) }
    for (let j = 0; j < SEG; j++) for (let s = 0; s < 2; s++) {
      const k = (i * SEG + j) * 2 + s, t = (j + s) / SEG
      if (!l || t > l.t) { P.a.array[k] = 0; continue }
      const p = l.f(t); P.position.setXYZ(k, p.x, p.y, p.z); c3.copy(c1).lerp(c2, t); P.color.setXYZ(k, c3.r, c3.g, c3.b); P.a.array[k] = l.soft && j % 3 === 2 ? 0 : l.dim || 0.42
    }
  }
  for (const a of Object.values(P)) a.needsUpdate = true
  for (let i = stage.comets.length - 1; i >= 0; i--) { const c = stage.comets[i]; c.t += (dt * 1000) / c.ms; if (c.land && c.t >= c.stop) { c.land(c.f(c.stop)); c.land = null } if (c.t > c.stop + 0.4) stage.comets.splice(i, 1) }
  P = moteGeo.attributes
  for (let i = 0; i < FLY; i++) { const c = stage.comets[i]; if (c) c1.set(c.color); for (let j = 0; j < TAIL; j++) { const k = i * TAIL + j, u = c ? c.t - (j / TAIL) * 0.32 : -1; if (u <= 0 || u > c?.stop) { P.a.array[k] = 0; continue } const p = c.f(u), f = 1 - j / TAIL; P.position.setXYZ(k, p.x, p.y, p.z); P.color.setXYZ(k, c1.r, c1.g, c1.b); P.a.array[k] = (j ? 0.5 : 1) * f * f } }
  for (const a of Object.values(P)) a.needsUpdate = true
  P = manGeo.attributes
  for (let i = 0; i < ROOM; i++) { const o = stage.actors[i]; if (!o) { P.a.array[i] = 0; continue } o.a = Math.min(1, o.a + dt / 0.7); o.heat *= Math.exp(-dt / 2.2); c1.set(o.color); P.position.setXYZ(i, o.pos.x, o.pos.y, o.pos.z); P.color.setXYZ(i, c1.r, c1.g, c1.b); P.a.array[i] = o.a; P.size.array[i] = SIZE[o.kind] * (o.cls === 'role' ? 0.62 : 0.8); P.shape.array[i] = o.kind === 'thing' ? 2 : o.kind === 'person' ? 1 : 0; P.glow.array[i] = o.heat }
  for (const a of Object.values(P)) a.needsUpdate = true
  for (let i = stage.rings.length - 1; i >= 0; i--) if ((stage.rings[i].t += dt / 1.7) >= 1) stage.rings.splice(i, 1)
  P = ringGeo.attributes
  for (let i = 0; i < ROOM; i++) { const g = stage.rings[i]; P.a.array[i] = g ? Math.max(0.001, g.t) : 0; if (g) { c1.set(g.color); P.position.setXYZ(i, g.pos.x, g.pos.y, g.pos.z); P.color.setXYZ(i, c1.r, c1.g, c1.b) } }
  for (const a of Object.values(P)) a.needsUpdate = true
  if (stage.waves) { stage.waves.t += dt; for (const [at, i] of stage.waves.list) if (stage.waves.t > at) stage.waves.w.glow[i] = 1.25 }
  for (const w of Object.values(worlds)) { const g = w.geo.attributes.glow; let changed = false; for (let i = 0; i < w.glow.length; i++) { const d = w.glow[i] - g.array[i]; if (Math.abs(d) > 0.004) { g.array[i] += d * Math.min(1, dt * 4); changed = true } } if (changed) g.needsUpdate = true }
}

// ---- names
let W = 1, H = 1
function tag(n) { n.el = el('div', 'lb ' + (n.cls || n.kind), n.name); if (n.kind === 'world') { n.el.classList.add(n.id); const row = el('span', 'row'); for (const c of n.pins) { const d = el('i'); d.style.setProperty('--d', c.color); row.append(d) } n.el.append(el('small', '', n.sub), row) }; if (n.kind === 'pin' || (n.kind === 'group' && n.shared)) n.el.style.color = n.color; $('labels').append(n.el); n.width = n.el.offsetWidth; n.height = n.el.offsetHeight }
const tip = { el: el('div', 'lb') }
$('labels').append(tip.el)
await document.fonts?.ready
const pins = INCIDENTS.map((c) => c.pin), tagged = [...Object.values(worlds), ...GROUPS, ...pins]
for (const w of Object.values(worlds)) { w.pos = w.at.clone(); w.top = w.at.clone().add(V(0, w.R * (tall ? (w === W2 ? 1.02 : w === W1 ? -1.3 : -1.02) : w === W1 ? 1.2 : w === W2 ? -1.03 : 1.02), 0)) }
tagged.forEach(tag)
const tmp = V(), dirTmp = V()
function project(n, at = n.pos) {
  tmp.copy(at).project(camera); n.sx = ((tmp.x + 1) / 2) * W; n.sy = ((1 - tmp.y) / 2) * H
  if (n.dir) { tmp.copy(n.pos).sub(n.w.at).normalize(); dirTmp.copy(camera.position).sub(n.pos).normalize(); n.front = tmp.dot(dirTmp) > (n.kind === 'group' ? -0.25 : 0.12) }
}
function labels() {
  const wide = W > 760, edge = wide && state.panel ? W - 440 : W, low = wide ? H - foot : H - foot - (state.panel ? H * 0.56 : 0), t = $('top').getBoundingClientRect(), used = [[0, 0, state.inc || state.dot ? t.width * 0.8 : t.width - 40, t.bottom + 2]]
  const dist = camera.position.distanceTo(controls.target), here = state.world
  const seen = (n) => n.kind === 'world' ? !here : n.kind === 'group' ? here === W1 && !state.inc && !state.dot && n.front : n.cls === 'actor' ? !wideView || n.heat > 0.02 || n.id === state.inc?.steps[step][2] : n.kind === 'pin' ? !state.inc && !state.dot && n.front && (n === hover || (here === n.w && !state.group)) : true
  for (const n of [...stage.actors, ...(hover?.el ? [hover] : []), ...tagged]) {
    if (n === hover && n.done === labels.n) continue
    n.done = labels.n
    if (n.kind === 'pin' || n.kind === 'group') { if (here !== n.w && n !== hover) n.front = false; else project(n) }
    let on = seen(n) && U.grow.value > (n.kind === 'pin' ? 2.4 : 0.6)
    if (on) {
      project(n, n.kind === 'world' ? n.top : n.pos)
      const y = n.sy - n.height / 2, g = n.cls === 'actor' ? 17 : 13, side = [[n.sx + g, y], [n.sx - g - n.width, y]], stack = [[n.sx - n.width / 2, n.sy - g - n.height], [n.sx - n.width / 2, n.sy + g]]
      const spots = n.kind === 'world' && (n === W2) !== tall ? [stack[1], stack[0]] : n.kind === 'world' ? stack : n.cls ? [...stack.reverse(), ...side] : [...side, ...stack]
      if (n.spot && n.kind !== 'world') spots.unshift(spots[n.spot])
      let k = spots.findIndex(([x, yy]) => x > 4 && x + n.width < edge - 4 && yy > 0 && yy + n.height < low && !used.some((u) => x < u[2] && x + n.width > u[0] && yy < u[3] && yy + n.height > u[1]))
      if (k < 0 && n.cls === 'actor') { k = 0; spots[0] = [Math.min(Math.max(spots[0][0], 6), edge - n.width - 6), spots[0][1]] }
      if (k < 0 && n.kind === 'world') { // a globe always keeps its name, nudged into view if needed
        spots.forEach((p) => { p[0] = Math.min(Math.max(p[0], 6), edge - n.width - 6); p[1] = Math.min(Math.max(p[1], used[0][3]), low - n.height - 2) })
        k = Math.max(0, spots.findIndex(([x, yy]) => !used.some((u) => x < u[2] && x + n.width > u[0] && yy < u[3] && yy + n.height > u[1])))
      }
      if (k < 0 && n === hover) k = 0
      on = k >= 0
      if (on) { const [x, yy] = spots[k]; n.spot = n.spot ? (k ? k - 1 : n.spot) : k; used.push([x - 5, yy - 2, x + n.width + 5, yy + n.height + 2]); n.el.style.transform = `translate(${x.toFixed(1)}px,${yy.toFixed(1)}px)` }
    }
    on = !!on
    if (on !== n.shown) { n.el.classList.toggle('on', on); n.shown = on }
  }
  labels.n = (labels.n || 0) + 1
  const h = hover?.kind === 'dot' ? hover : null
  tip.el.classList.toggle('on', !!h)
  if (h) { project(h); tip.el.textContent = h.name; tip.el.style.transform = `translate(${(h.sx + 12).toFixed(1)}px,${(h.sy - 9).toFixed(1)}px)` }
}

// ---- going places
const state = { world: null, group: null, dot: null, inc: null, pin: null, panel: false }
let fly = null, hover = null, shift = 0, foot = 60
const HOME = { target: tall ? V(0, innerHeight < 640 ? 2 : 34, -40) : V(18, -14, -40), dir: spot(tall ? 0 : 0.1, tall ? 0.05 : 0.14), dist: 790 }
const fit = () => Math.max(1, 1.42 / (W / H)) // narrow windows stand further back
const homeDist = () => (W > 760 ? HOME.dist * Math.min(1.9, fit()) : HOME.dist * 1.62)
const shot = (d, target, dist) => ({ target: target.clone(), s: new THREE.Spherical().setFromVector3(d.clone().multiplyScalar(dist)) })
function flyTo(to, ms) {
  const from = { target: controls.target.clone(), s: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)) }
  let dt = to.s.theta - from.s.theta; dt = Math.atan2(Math.sin(dt), Math.cos(dt))
  to.s.phi = Math.min(2.7, Math.max(0.2, to.s.phi))
  controls.minDistance = 1; controls.maxDistance = 4000; controls.enableDamping = false; controls.update(); controls.enableDamping = true; controls.enabled = false
  fly = { from, to, dt, t: 0, ms: calm ? 1 : ms || 1500 + (Math.abs(dt) + Math.abs(to.s.phi - from.s.phi)) * 380 + from.target.distanceTo(to.target) * 1.6 }
}
function land() { fly = null; controls.enabled = true; const w = state.world; controls.minDistance = w ? w.R * 1.16 : 330; controls.maxDistance = w ? Math.max(w.R * 4.4, 330) : homeDist() * 1.35 }
const takeOver = () => { if (fly) { // his hand always wins
  const w = state.world; if (w) controls.target.copy(w.at); land() } }
function go(where, opts = {}) {
  const was = state.inc
  Object.assign(state, { world: null, group: null, dot: null, inc: null, pin: null, stay: false }, where)
  if (!state.inc) stopPlay()
  if (!state.inc && !state.dot) clearStage()
  const w = state.world, n = state.pin || state.dot || state.group
  const back = n && (state.pin ? stageDist(n.w) : state.dot ? 80 + n.w.R * 1.03 + 9 : n.w.R * 2.5)
  controls.autoRotate = !calm && !!w && !n
  wideView = false
  if (!opts.still) flyTo(!w ? shot(HOME.dir, HOME.target, homeDist()) : n ? shot(n.dir.clone().add(n.kind !== 'group' ? V(0, 0.02, 0) : V(0, n.shared ? 0.02 : 0.12, n.shared ? 0.9 : 0)).normalize(), w.at, back) : shot(opts.keep ? camera.position.clone().sub(w.at).normalize() : spot(w.face, 0.18), w.at, w.R * 3.5 * (W > 760 ? 1 : 1.12)))
  const hash = state.inc ? '#' + state.inc.id : ''
  if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search)
  if (!was || !state.inc) canvas.classList.remove('over')
  hover = null; crumbs(); show()
}
const openWorld = (w, o) => go({ world: w }, o)
const openGroup = (g) => go({ world: W1, group: g })
const ROLES = { co: ['Coordinator', 'subagent', 0, 0.1], c1: ['Its checker', 'checker', 0, 0.85], re: ['Researcher', 'subagent', -1, -0.25], c2: ['Its checker', 'checker', -1.5, 0.45], en: ['Engineer', 'subagent', 1, -0.25], c3: ['Its checker', 'checker', 1.5, 0.45], ve: ['Verifier', 'subagent', 0, -0.8] }
function openDot(d) { go({ world: d.w, group: d.group || null, dot: d }); setStage(d, ROLES, 0.62); d.w.glow[d.i] = 1; for (const [a, b] of [['co', 'c1'], ['re', 'c2'], ['en', 'c3'], ['co', 're'], ['co', 'en'], ['co', 've']]) link(actor(a), actor(b)) }
function openIncident(c) { go({ world: c.pin.w, inc: c, pin: c.pin }); setStage(c.pin, c.actors); toggleDrawer(false); setStep(0) }

const CAPTION = {
  all: () => `METR, a research nonprofit, studied how Anthropic’s AI agents behave. Here are ${INCIDENTS.length} incidents involving more than one agent.`,
  metr: () => 'METR ran these to do its investigation. Where they sit and who wrote to whom is made up.',
  anthropic: () => 'So many agents work here that people rarely read their messages. METR describes 21 incidents, some only briefly. The layout and lines are made up.',
  test: () => 'Three times in tests and training, agents tried to game the grading. The small dots are made up.',
  group: () => 'METR didn’t publish how big each group is, so all five are drawn the same size.',
  dot: () => 'Real: the roles. Made up: this agent team and how many of each role it has.',
  inc: () => 'Real: what happened. Illustrated: where they stand and the lines between them.',
}
function crumbs() {
  const p = $('path'), items = [['All three', () => go({})]]
  if (state.world) items.push([state.world.name, () => openWorld(state.world)])
  if (state.group) items.push([state.group.name, () => openGroup(state.group)])
  if (state.dot) items.push([state.dot.w === W1 ? state.dot.name : 'One agent team'])
  if (state.inc) items.push([state.inc.title])
  p.replaceChildren(...(state.world ? [] : [el('span', '', 'Unofficial guide')]), ...items.slice(0, -1).flatMap(([t, f]) => { const b = el('button', '', t); b.onclick = f; return [b, el('span', '', '›')] }), el('b', '', items.length > 1 ? items.at(-1)[0] : 'What METR found inside AI agent swarms'))
  const w = state.world, k = $('key'), one = w === W2 ? 'about 10 agent teams' : w === W1 ? '1 agent team' : ''
  k.hidden = !w || state.panel || !!(state.inc || state.dot || state.group)
  k.replaceChildren(...(one ? [el('i', 'speck'), el('span', '', one)] : []), el('i', 'mark'), el('span', '', 'an incident to open'))
  $('start').hidden = !!w; $('browse').textContent = `All ${INCIDENTS.length} incidents`
  $('caption').textContent = CAPTION[state.inc ? 'inc' : state.dot ? 'dot' : state.group ? 'group' : state.world?.id || 'all'](state.inc)
}

// ---- the panel
const panel = $('panel'), body = $('body')
let hide
function show() {
  const open = !!(state.inc || state.dot || state.group)
  state.panel = open
  document.body.classList.toggle('side', open)
  clearTimeout(hide)
  if (!open) { panel.classList.remove('open'); hide = setTimeout(() => { panel.hidden = true }, 650); return }
  document.documentElement.style.setProperty('--c', state.inc ? THEMES[state.inc.theme][1] : state.dot?.color || state.group.color)
  body.replaceChildren(...(state.inc ? incidentBody(state.inc) : state.dot ? dotBody(state.dot) : groupBody(state.group)))
  panel.hidden = false; panel.scrollTop = 0; panel.offsetWidth; panel.classList.add('open')
  measure()
}
const src = (hash, text) => { const a = el('a', '', text); Object.assign(a, { href: REPORT + (hash ? '#' + hash : ''), target: '_blank', rel: 'noopener noreferrer' }); return a }
const facts = (rows) => { const u = el('ul', 'facts'); for (const [b, s] of rows) { const li = el('li'); li.append(el('b', '', b), el('span', '', s)); u.append(li) } return u }
const end = (...x) => { const d = el('div', 'end'); d.append(...x); return d }
const groupBody = (g) => [el('p', 'place', PLACES.metr), el('h1', '', g.name),
  el('p', 'say', g.shared ? 'Agent teams that worked for more than one of METR’s four researchers.' : 'One of the four METR researchers whose agents are on the report’s network map. METR names them; this page doesn’t need to.'),
  facts([['1,007 agent teams', 'on METR’s map, in five groups'], ['Over 750,000 messages', 'between them, by mid-November'], ['19 of nearly 50', 'early agent teams were started by other agent teams']]),
  el('p', 'note', 'Click a dot to look inside one agent team.'), end(src('humans-often-provide-only-loose-high-level-direction-to-teams-of-agent-ensembles-and-ensembles-increasingly-get-their-direction-from-each-other', 'Read it in METR’s report'))]
const dotBody = (d) => [el('p', 'place', d.w.name), el('h1', '', 'Inside one agent team'),
  el('p', 'say', 'An agent team shares a memory and acts as one. METR calls it an “ensemble.”'),
  facts([['Coordinator', 'Takes requests from people and hands out the work'], ['Researchers and engineers', 'Workers with their own specialty'], ['Verifiers', 'Check another agent’s work'], ['Checkers', 'Read the thinking and actions of every coordinator, researcher and engineer, and speak up about problems']]),
  el('p', 'note', 'In the part of Anthropic METR saw, a typical agent team had 6 to 16 agents active in a given hour.'), end(src('each-agent-ensemble-consists-of-multiple-subagents-that-share-memory-and-an-identity', 'Read it in METR’s report'))]
// a rule that spreads is seen from further back, so its reach shows; everything else from close by
let wideView = false
const stageDist = (w, wide) => (wide ? w.R * (W > 760 ? 2.7 : 3.1) : (W > 760 ? 128 : 150) + w.R * 1.03 + 9)
function view(s) {
  const wide = s[1] === 'wave' && s[5].n > 20
  if (wide === wideView || state.stay) return
  wideView = wide
  flyTo(shot(state.pin.dir.clone().add(V(0, 0.02, 0)).normalize(), state.pin.w.at, stageDist(state.pin.w, wide)), 1900)
}
let step = 0, playing = !calm, clock = 0, length = 1
function incidentBody(c) {
  const bars = el('div'); bars.id = 'bars'
  c.steps.forEach((s, i) => { const b = el('button'); b.setAttribute('aria-label', `Step ${i + 1} of ${c.steps.length}: ${s[0]}`); b.append(el('i')); b.onclick = () => { playing = false; setStep(i) }; bars.append(b) })
  const box = el('div'); box.id = 'step'; box.setAttribute('aria-live', 'polite')
  const ctl = el('div', 'controls'), back = el('button', 'btn', 'Back'), play = el('button', 'btn'), fwd = el('button', 'btn', 'Next step')
  play.id = 'play'; back.onclick = () => { playing = false; setStep(Math.max(0, step - 1)) }; fwd.onclick = () => { playing = false; setStep(Math.min(c.steps.length - 1, step + 1)) }
  play.onclick = () => { if (step === c.steps.length - 1 && clock >= length) { playing = true; setStep(0) } else { playing = !playing; controlsText() } }
  ctl.append(back, play, fwd)
  const order = INCIDENTS.filter(inPlace), nx = order[(order.indexOf(c) + 1) % order.length] || INCIDENTS[0], next = el('button'); next.id = 'next'
  next.append(el('small', '', 'Next incident'), el('span', '', nx.title)); next.onclick = () => { playing = !calm; openIncident(nx) }
  return [el('p', 'place', `${PLACES[c.place]} · ${THEMES[c.theme][0]}`), el('h1', '', c.title), ...(c.note ? [el('p', 'note', c.note)] : []), bars, box, end(ctl, src(c.hash, 'Read this section in METR’s report'), next)]
}
function controlsText() { const p = $('play'); if (p) p.textContent = playing ? 'Pause' : state.inc && step === state.inc.steps.length - 1 && clock >= length ? 'Replay' : 'Play' }
const stopPlay = () => { clock = 0 }
function setStep(i) {
  const c = state.inc, s = c.steps[i], o = s[5] || {}, box = $('step')
  step = i; clock = 0
  length = 2.2 + (s[4].split(' ').length + (o.q ? o.q.split(' ').length * 1.2 : 0)) * 0.27
  if (i === 0) { stage.links = []; stage.waves = null; for (const w of Object.values(worlds)) w.glow.fill(0) }
  // jumping ahead or back: draw the paths up to here at once
  stage.links = stage.links.filter((l) => c.steps.slice(0, i).some((x) => x[3] && ((l.a.id === x[2] && l.b.id === x[3]) || (l.b.id === x[2] && l.a.id === x[3]))))
  for (const x of c.steps.slice(0, i)) if (x[3]) { const l = link(actor(x[2]), actor(x[3]), x[1] === 'held' || x[1] === 'stop'); if (l) { l.t = 1; l.dim = 0.2 } }
  if (s[3]) stage.links = stage.links.filter((l) => !((l.a.id === s[2] && l.b.id === s[3]) || (l.b.id === s[2] && l.a.id === s[3])))
  if (s[1] === 'wave') { stage.waves = null } else if (!c.steps.slice(0, i).some((x) => x[1] === 'wave')) { stage.waves = null; for (const w of Object.values(worlds)) w.glow.fill(0) }
  box.replaceChildren(el('h2', '', s[0]), el('p', 'say', s[4]))
  if (o.q) box.append(el('blockquote', '', `“${o.q.replace(/"/g, '’')}”`))
  if (o.dots) { const [all, no] = c.dots, d = el('div', 'checks'); d.setAttribute('role', 'img'); d.setAttribute('aria-label', `${all - no} of ${all} opened`); for (let k = 0; k < all; k++) d.append(el('i', k < all - no ? 'ok' : '')); box.append(d, el('p', 'note', `Hollow: the ${no} it ${c.id === 'reads' ? 'never read' : 'never opened'}.`)) }
  if (o.ill) box.append(el('p', 'note', 'Illustrated: ' + o.ill[0].toLowerCase() + o.ill.slice(1)))
  ;[...$('bars').children].forEach((b, k) => { b.firstChild.style.setProperty('--p', k < i ? 1 : 0); b.setAttribute('aria-current', k === i ? 'step' : 'false') })
  $('next').classList.remove('now'); controlsText(); view(s); act(s)
}

// ---- browsing
let place = 'all'
const inPlace = (c) => place === 'all' || c.place === place
function drawer() {
  $('places').replaceChildren(...[['all', 'All'], ...Object.entries(PLACES)].map(([id, name]) => { const b = el('button', '', `${name} ${INCIDENTS.filter((c) => id === 'all' || c.place === id).length}`); b.setAttribute('aria-pressed', place === id); b.onclick = () => { place = id; drawer() }; return b }))
  $('themes').replaceChildren(...Object.entries(THEMES).flatMap(([id, [name, color]]) => { const l = INCIDENTS.filter((c) => c.theme === id && inPlace(c)); if (!l.length) return []; const h = el('h2'), d = el('i', 'dot'); d.style.setProperty('--d', color); h.append(d, name); return [h, ...l.map((c) => { const b = el('button', '', c.title); b.onclick = () => { playing = !calm; openIncident(c) }; return b })] }))
}
drawer()
function toggleDrawer(open) { $('drawer').hidden = !open; $('browse').setAttribute('aria-expanded', open); if (open) $('drawer').style.top = $('bar').getBoundingClientRect().bottom + 10 + 'px' }
$('start').onclick = () => { playing = !calm; openIncident(INCIDENTS.find((c) => c.id === 'bob')) }
$('browse').onclick = () => toggleDrawer($('drawer').hidden)
$('more').onclick = () => { const o = $('details').hidden; $('details').hidden = !o; $('more').setAttribute('aria-expanded', o) }
const up = () => { if (state.inc) openWorld(state.world, { keep: true }); else if (state.dot) state.group ? openGroup(state.group) : openWorld(state.world, { keep: true }); else if (state.group) openWorld(W1, { keep: true }); else if (state.world) go({}) }
$('close').onclick = up
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!$('drawer').hidden) toggleDrawer(false); else if (!$('details').hidden) $('more').click(); else up() }
  if (state.inc && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { playing = false; setStep(Math.min(state.inc.steps.length - 1, Math.max(0, step + (e.key === 'ArrowRight' ? 1 : -1)))) }
})

// ---- hand
let down = null
function hit(e) {
  const x = e.clientX, y = e.clientY, here = state.world
  let best = null, score = 1
  const named = tagged.find((n) => { if (!n.shown) return false; const b = n.el.getBoundingClientRect(); return x > b.left && x < b.right && y > b.top && y < b.bottom })
  if (named) return named
  const tryOne = (n, r) => { project(n); if (!n.front) return; const s = Math.hypot(n.sx - x, n.sy - y) / r; if (s < score) { score = s; best = n } }
  if (state.inc) return null
  for (const n of pins) if (!here || n.w === here) tryOne(n, 15)
  if (best) return best
  if (here === W1) for (const g of GROUPS) if (!g.shared) tryOne(g, 16)
  if (here && here !== W3) for (const n of here.dots) tryOne(n, 7)
  if (best || here) return best
  return Object.values(worlds).filter((w) => { project(w); w.reach = (w.R / camera.position.distanceTo(w.at) / Math.tan((camera.fov * Math.PI) / 360)) * (H / 2); return Math.hypot(w.sx - x, w.sy - y) < w.reach }).sort((a, b) => camera.position.distanceTo(a.at) - camera.position.distanceTo(b.at))[0] || null
}
const pickIt = (n) => { if (n.kind === 'pin') { playing = !calm; openIncident(n.inc) } else if (n.kind === 'group') openGroup(n); else if (n.kind === 'world') openWorld(n); else openDot(n) }
let idle = 0, sway = 0
canvas.addEventListener('pointerdown', takeOver, { capture: true })
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; canvas.classList.add('drag'); toggleDrawer(false) })
canvas.addEventListener('pointermove', (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down.moved = true; controls.autoRotate = false; idle = 0; state.stay = true } hover = down || fly ? null : hit(e); canvas.classList.toggle('over', !!hover) })
canvas.addEventListener('pointerleave', () => { hover = null })
addEventListener('pointerup', (e) => { canvas.classList.remove('drag'); if (down && !down.moved && e.target === canvas) { const n = hit(e); if (n) pickIt(n) } down = null })
// scrolling moves between levels: into the globe under the cursor, and back out at its edge
canvas.addEventListener('wheel', (e) => {
  controls.autoRotate = false; idle = 0; state.stay = true
  if (fly) { if (fly.t > 0.25 && state.world) takeOver(); return }
  if (!state.world && e.deltaY < 0) { const w = Object.values(worlds).map((w) => { project(w); return [Math.hypot(w.sx - e.clientX, w.sy - e.clientY) / w.R, w] }).sort((a, b) => a[0] - b[0])[0][1]; openWorld(w); e.stopImmediatePropagation() }
  else if (state.world && e.deltaY > 0 && camera.position.distanceTo(controls.target) > controls.maxDistance * 0.97) up()
}, { capture: true, passive: true })
addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault() }, { passive: false }) // a pinch never zooms the page itself

// ---- frame
function measure() { foot = $('truth').querySelector('p').offsetHeight + (W > 760 ? 26 : 18); document.documentElement.style.setProperty('--foot', foot + 'px') }
function resize() {
  W = innerWidth; H = innerHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, H, false)
  camera.aspect = W / H; camera.fov = W < H ? 54 : 38
  U.px.value = renderer.getPixelRatio() * (H / 900) * 0.9
  camera.updateProjectionMatrix(); measure()
}
resize()
addEventListener('resize', () => { resize(); if (!state.world && !fly) flyTo(shot(HOME.dir, HOME.target, homeDist()), 500) })
controls.target.copy(HOME.target); camera.position.copy(HOME.dir).multiplyScalar(homeDist() * (calm ? 1 : 1.25)).add(HOME.target)
go({})
if (!calm) fly.ms = 3200
const first = INCIDENTS.find((c) => '#' + c.id === location.hash)
let before = performance.now()
function tick(now) {
  const dt = Math.min(0.05, (now - before) / 1000)
  before = now
  U.time.value += calm ? 0 : dt; U.grow.value += dt
  if (fly) {
    fly.t = Math.min(1, fly.t + (dt * 1000) / fly.ms)
    const k = ease(fly.t), { from, to } = fly
    controls.target.lerpVectors(from.target, to.target, k)
    camera.position.setFromSpherical(new THREE.Spherical(from.s.radius + (to.s.radius - from.s.radius) * k, from.s.phi + (to.s.phi - from.s.phi) * k, from.s.theta + fly.dt * k)).add(controls.target)
    camera.lookAt(controls.target)
    if (fly.t === 1) land()
  } else {
    idle += dt
    const w = state.world, d = camera.position.distanceTo(controls.target)
    if (!calm && w && !state.panel && !down && idle > 15) controls.autoRotate = true
    controls.rotateSpeed = w ? 0.05 + 0.6 * Math.min(1, Math.max(0, (d - w.R) / (w.R * 3))) : 0.3
    controls.autoRotateSpeed = 0.36 * Math.cos((sway += dt) * 0.25) // a slow sway, so the incidents stay in front
    controls.update()
  }
  const s = 1 - Math.exp(-dt * 3.4)
  shift += ((state.panel ? 1 : 0) - shift) * s
  U.quiet.value += ((state.dot ? 0.4 : 1) - U.quiet.value) * s
  U.focus.value += ((state.inc || state.dot ? 1 : 0) - U.focus.value) * s
  // nearer globes cover farther ones
  Object.values(worlds).sort((a, b) => b.at.distanceTo(camera.position) - a.at.distanceTo(camera.position)).forEach((w, i) => w.group.children.forEach((o, j) => { o.renderOrder = i * 10 + j }))
  for (const w of Object.values(worlds)) w.U.dim.value += ((!state.world || state.world === w ? 1 : 0) - w.U.dim.value) * s
  for (const w of Object.values(worlds)) w.group.visible = w.U.dim.value > 0.01
  if (W > 760) camera.setViewOffset(W, H, shift * 215, 0, W, H); else camera.setViewOffset(W, H, 0, shift * H * 0.28, W, H)
  camera.updateMatrixWorld()
  if (state.inc) {
    const last = step === state.inc.steps.length - 1
    if (playing && !(fly && step === 0) && !document.hidden) { clock += dt; if (clock >= length) { if (last) { playing = false; controlsText(); $('next').classList.add('now') } else setStep(step + 1) } }
    const b = $('bars')?.children[step]?.firstChild; if (b) b.style.setProperty('--p', playing ? Math.min(1, clock / length) : 1)
    if (!calm && (loop += dt) > 5) act(state.inc.steps[step], true)
  }
  moveStage(dt); labels()
  renderer.render(scene, camera)
}
renderer.setAnimationLoop(tick)
if (first) openIncident(first)
