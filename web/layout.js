// Where everything sits. Projects are clusters spread over the globe, sessions sit around their project,
// and subagents ring the session they belong to. The same data always gives the same globe.
import * as THREE from './three/three.module.js'
import { R } from './skin.js'

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const TURN = 2.39996
export const ring = (i, from = 0.052) => { const a = i * TURN, r = from + 0.027 * Math.sqrt(i); return [Math.cos(a) * r, Math.sin(a) * r] }
// on a small globe every step a session took is a dot, winding outward like the seeds of a sunflower
export const MAX_STEPS = 400
export const seed = (i) => { const a = i * TURN + 1, r = 0.02 + 0.0036 * Math.sqrt(i); return [Math.cos(a) * r, Math.sin(a) * r] }
export const inner = (n) => (n.steps ? Math.max(0.052, 0.036 + 0.0036 * Math.sqrt(Math.min(n.steps, MAX_STEPS) + 20)) : 0.052)
/** A point x, y (radians) away from a direction, along the surface. */
export function around(center, x, y) {
  const east = V(0, 1, 0).cross(center)
  if (east.lengthSq() < 1e-8) east.set(1, 0, 0)
  east.normalize()
  const north = center.clone().cross(east), a = Math.hypot(x, y)
  if (!a) return center.clone()
  return center.clone().multiplyScalar(Math.cos(a)).addScaledVector(east, Math.sin(a) * x / a).addScaledVector(north, Math.sin(a) * y / a)
}
export const place = (n, dir, r) => { n.dir = dir.clone().normalize(); n.pos = n.dir.clone().multiplyScalar(r) }

// circles packed calmly around a center
function pack(list) {
  const n = list.length, items = list.map((it, i) => ({ ...it, a: i * TURN, d: 0 }))
  let area = 0
  for (const [i, it] of items.entries()) { area += (it.r + 0.011) ** 2 * 1.35; it.d = Math.sqrt(area + 0.0036) ; it.x = Math.cos(it.a) * it.d; it.y = Math.sin(it.a) * it.d; it.i = i }
  const rounds = Math.min(300, Math.ceil(6e6 / (n * n + 1)))
  for (let k = 0; k < rounds; k++) {
    for (let i = 0; i < n; i++) {
      const a = items[i]
      a.x *= 0.99; a.y *= 0.99
      const d = Math.hypot(a.x, a.y) || 1e-6, min = a.r + 0.055
      if (d < min) { a.x *= min / d; a.y *= min / d }
      for (let j = 0; j < i; j++) {
        const b = items[j], dx = a.x - b.x, dy = a.y - b.y, m = a.r + b.r + 0.02, dd = dx * dx + dy * dy
        if (dd < m * m) { const l = Math.sqrt(dd) || 1e-6, p = (m - l) / 2 / l; a.x += dx * p; a.y += dy * p; b.x -= dx * p; b.y -= dy * p }
      }
    }
  }
  return items
}

export function layout(G, byId) {
  const projects = G.nodes.filter((n) => n.kind === 'project'), leads = G.nodes.filter((n) => n.kind === 'lead')
  const helpers = new Map(), sessions = new Map()
  for (const n of G.nodes) {
    if (n.kind === 'helper') (helpers.get(n.session) || helpers.set(n.session, []).get(n.session)).push(n)
    if (n.kind === 'session') (sessions.get(n.project) || sessions.set(n.project, []).get(n.project)).push(n)
  }
  const room = (n) => { const h = (helpers.get(n.id) || []).length; return h ? inner(n) + 0.01 + 0.027 * Math.sqrt(h) : n.steps ? inner(n) : 0.036 }
  const clusters = projects.map((p) => {
    const items = pack((sessions.get(p.id) || []).map((n) => ({ n, r: room(n) }))), all = [{ x: 0, y: 0, r: 0.04 }, ...items]
    const mid = (k) => (Math.min(...all.map((i) => i[k] - i.r)) + Math.max(...all.map((i) => i[k] + i.r))) / 2, x = mid('x'), y = mid('y')
    for (const i of items) { i.x -= x; i.y -= y }
    return { p, items, x: -x, y: -y, e: Math.max(0.07, Math.hypot(x, y) + 0.03, ...items.map((i) => Math.hypot(i.x, i.y) + i.r)) + 0.025 }
  })

  // one scale for the whole globe: a few projects spread out, a crowd shrinks to fit
  const sum = clusters.reduce((s, c) => s + c.e * c.e, 0) || 1, widest = Math.max(0.01, ...clusters.map((c) => c.e))
  const tiny = clusters.reduce((n, c) => n + c.items.length, 0) <= 3
  let s = Math.min(tiny ? 5.2 / Math.sqrt(clusters.length) : 3.4, Math.sqrt((clusters.length > 6 ? 2.7 : 1.75) / sum), 1.15 / widest)
  const seats = clusters.map((_, i) => { const n = clusters.length
    if (n <= 6) { const side = Math.ceil(i / 2) * (i % 2 ? 1 : -1), lat = [0.42, 0.62, 0.62, 0.1, 0.1, -0.2][i], lon = side * (n < 4 ? 0.75 : 0.95) + 0.6; return V(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)) } // a few projects stay on the side facing you
    if (!i) return V(Math.sin(0.6) * 0.95, 0.31, Math.cos(0.6) * 0.95) // the biggest one, front and center
    const y = 0.62 - 1.3 * ((i * 0.618 + 0.5) % 1), r = Math.sqrt(1 - y * y), a = i * TURN + 0.6; return V(Math.sin(a) * r, y, Math.cos(a) * r) })
  for (let round = 0; round < 24; round++) {
    let worst = 0
    for (let k = 0; k < 160; k++) {
      worst = 0
      for (let i = 0; i < seats.length; i++) for (let j = 0; j < i; j++) {
        const need = (clusters[i].e + clusters[j].e) * s, gap = seats[i].angleTo(seats[j])
        if (gap >= need) continue
        worst = Math.max(worst, need - gap)
        const push = seats[i].clone().sub(seats[j]).normalize().multiplyScalar((need - gap) * 0.32)
        const hold = !j && seats.length > 6 // the biggest project stays put and the others make room
        seats[i].add(hold ? push.multiplyScalar(2) : push).normalize(); if (!hold) seats[j].sub(push).normalize()
      }
      for (const [i, d] of seats.entries()) { // keep the top clear for you, and big clusters off the poles
        const lat = Math.asin(d.y), top = Math.max(0.1, 1.28 - clusters[i].e * s), low = -Math.max(0.15, 1.2 - clusters[i].e * s), to = Math.min(top, Math.max(low, lat))
        if (to !== lat) { const lon = Math.atan2(d.x, d.z); d.set(Math.sin(lon) * Math.cos(to), Math.sin(to), Math.cos(lon) * Math.cos(to)) }
      }
    }
    if (worst < 0.02) break
    s *= 0.96
  }
  const pole = V(0, 1, 0)
  place(byId.get('you'), pole, R * (leads.length ? 1.4 : 1.24))
  for (const c of clusters) { const at = seats[clusters.indexOf(c)]; place(c.p, around(at, c.x * s, c.y * s), R * 1.015); for (const i of c.items) place(i.n, around(at, i.x * s, i.y * s), R * 1.02) }
  leads.forEach((n, i) => place(n, around(pole, i * 0.12, 0), R * 1.1))
  for (const [id, list] of helpers) { const p = byId.get(id); if (p?.pos) list.forEach((h, i) => { const [x, y] = ring(i, inner(p)), k = p.kind === 'lead' ? 1 : s; place(h, around(p.dir, x * k, y * k), p.pos.length() - 1 + ((i * 7) % 5) * 0.55) }) }
  return { projects, helpers, scale: s, tiny, middle: seats.length > 6 ? seats[0] : seats.reduce((a, b) => a.add(b), V()).normalize() }
}
