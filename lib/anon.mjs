// The anonymous copy: what the share page and screen recordings get.
// Every object is built fresh from a short list of safe fields, so a new field added elsewhere can't leak in.
// Kept: shape, sizes, which swarm is busy. Left out: names, titles, text, files, paths, models, dates, real ids.
import fs from 'node:fs'
import path from 'node:path'
import { randomInt } from 'node:crypto'

const A = 'Amber Birch Brass Bright Calm Cedar Clear Cobalt Copper Coral Crisp Dusty Early Ember Fern Flint Frost Gentle Golden Granite Hazel Hidden Indigo Ivory Jade Kind Late Linen Lunar Maple Marble Mellow Misty Mossy North Olive Opal Pale Pearl Pine Plum Quick Quiet Ripe Rosy Russet Sandy Silver Slate Soft Solar South Still Sunny Swift Tidal Topaz Velvet Violet Warm Wild Willow Winter Wooden'.split(' ')
const B = 'Badger Beacon Bear Bridge Brook Canyon Comet Cove Crane Creek Delta Dolphin Dune Eagle Falcon Field Finch Forest Fox Garden Glade Grove Harbor Hare Hawk Heron Hill Island Kite Lagoon Lake Lantern Lark Lynx Marsh Meadow Mesa Moth Newt Orchard Otter Owl Panda Peak Pebble Plover Pond Raven Reef Ridge River Robin Seal Shore Sparrow Spring Stork Summit Swan Tiger Trail Valley Walrus Wren'.split(' ')

export class Anon {
  constructor({ dir, log }) {
    Object.assign(this, { file: path.join(dir, 'swarm-viewer.names.json'), log, ids: new Map(), names: null })
  }
  // Ids are counters handed out while the server runs. They say nothing about the real ones.
  id(real) {
    if (real === null || real === undefined) return null
    if (real === 'you') return 'you'
    if (!this.ids.has(real)) this.ids.set(real, 'n' + (this.ids.size + 1))
    return this.ids.get(real)
  }
  // Names are picked at random once and kept in a private file, so a swarm keeps its name next time.
  name(key, realNames) {
    if (!this.names) { try { this.names = JSON.parse(fs.readFileSync(this.file, 'utf8')) } catch { this.names = {} } }
    if (Object.hasOwn(this.names, key)) return this.names[key]
    const used = new Set(Object.values(this.names))
    let n
    do n = `${A[randomInt(A.length)]} ${B[randomInt(B.length)]}${used.size > 2000 ? ' ' + randomInt(1000) : ''}`
    while (used.has(n) || realNames.has(n.toLowerCase()))
    this.names[key] = n
    this.dirty = true
    return n
  }
  save() {
    if (!this.dirty) return
    this.dirty = false
    try { fs.writeFileSync(this.file, JSON.stringify(this.names, null, 1), { mode: 0o600 }) } catch (e) { this.log('made-up names will change next time, they could not be saved:', e.code || 'error') }
  }

  globe(g, links) {
    const real = new Set(g.nodes.filter((n) => n.kind === 'project').map((n) => n.name.toLowerCase()))
    const nodes = g.nodes.map((n) => ({
      id: this.id(n.id), kind: n.kind, parent: this.id(n.parent), project: this.id(n.project), session: this.id(n.session), working: !!n.working, steps: n.steps ?? null,
      name: n.kind === 'you' ? 'You' : n.kind === 'project' ? this.name(n.id.slice(2), real) : n.kind === 'helper' ? 'Subagent' : 'Session',
    }))
    this.save()
    return { anon: true, nodes, links: links.map((l) => ({ from: this.id(l.from), to: this.id(l.to), count: l.count })) }
  }
  event(e, zero) {
    return {
      id: this.id('e:' + e.id), kind: e.kind, from: this.id(e.from), to: this.id(e.to), t: zero === undefined ? null : e.t - zero, // time since the replay began, not the time of day
      helper: e.helper ? { id: this.id(e.helper.id), kind: 'helper', parent: this.id(e.helper.parent), session: this.id(e.helper.session), name: 'Subagent' } : null,
    }
  }
  feed(f) { return { from: 0, to: f.to - f.from, events: f.events.map((e) => this.event(e, f.from)), ticks: f.ticks.map(([t, n]) => [t - f.from, this.id(n)]), waiting: f.waiting.map((x) => this.id(x)) } }
  live(type, d) {
    if (type === 'tick') return { node: this.id(d.node) }
    if (type === 'waiting') return { waiting: d.waiting.map((x) => this.id(x)) }
    return { ...this.event(d), waiting: d.waiting.map((x) => this.id(x)) }
  }
}
