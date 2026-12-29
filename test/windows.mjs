// Runs lib/ with Node's Windows path rules, on a Mac or Linux. It checks path handling only, not a real Windows computer.
import assert from 'node:assert/strict'
import { register } from 'node:module'

const swap = `import path from 'node:path'; export default path.win32`
const hook = `export async function resolve(s, c, next) { return s === 'node:path' && c.parentURL.includes('/lib/') ? { url: 'data:text/javascript,' + ${JSON.stringify(encodeURIComponent(swap))}, shortCircuit: true } : next(s, c) }`
register('data:text/javascript,' + encodeURIComponent(hook))
const { Chats } = await import('../lib/chats.mjs'), { makeMask } = await import('../lib/mask.mjs')

const chats = (hide) => new Chats({ dir: 'C:\\Users\\Zed\\.claude', days: 30, hide, mask: (s) => s, log() {} })
const key = 'c--Users-Zed-work-client', cwd = 'c:\\Users\\Zed\\work\\client'
for (const h of ['client', 'Client', '~/work/client', '~\\work', 'C:\\Users\\Zed\\work\\client', 'C:/Users/Zed/work']) { assert.ok(chats([h]).hiddenProject(key, cwd), h); assert.ok(chats([h]).hiddenProject('other', cwd), h + ' by path') }
for (const h of ['clien', '~/work/clie', 'D:\\Users\\Zed\\work']) assert.ok(!chats([h]).hiddenProject('c--Users-Zed-work-client', cwd), h)
const c = chats([])
assert.equal(c.projectName(key, cwd), 'client')
assert.equal(c.projectName('x', 'c:\\Users\\Zed'), 'Home folder')
assert.equal(c.tidy(cwd), '~\\work\\client')
const seen = []
c.file = (p) => { seen.push(p); return null }
c.instructions(cwd)
assert.ok(seen.includes('c:\\Users\\Zed\\work\\CLAUDE.md'))
assert.ok(!seen.some((p) => /^c:\\(Users\\)?(Zed\\)?(CLAUDE|\.claude)/.test(p)), 'stops at the home folder')
const m = makeMask()
for (const t of ['C:\\Users\\Zed\\a', 'c:/Users/Zed/a', 'C:\\\\Users\\\\Zed\\\\a']) assert.match(m(t), /^~[\\/]+a$/, t)
assert.equal(m('C:\\Users\\Zedd\\a'), 'C:\\Users\\Zedd\\a')
