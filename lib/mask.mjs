// Hides keys, passwords and account numbers in any text before it leaves the server.
// It works on patterns, so it can miss a secret that looks like an ordinary word.
import os from 'node:os'

const HOME = os.homedir()
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const KEYS = new RegExp([
  '-----BEGIN [A-Z ]*PRIVATE KEY-----[\\s\\S]*?(?:-----END [A-Z ]*-----|$)',
  '\\b(?:sk|pk|rk)[-_][\\w-]{16,}', // Anthropic, OpenAI, Stripe
  '\\bgh[pousr]_\\w{20,}', '\\bgithub_pat_\\w+', '\\bglpat-[\\w-]{16,}', '\\bnpm_\\w{20,}', '\\bhf_\\w{20,}',
  '\\bxox\\w-[\\w-]+', 'hooks\\.slack\\.com/services/\\S+', '\\bAKIA\\w{16}', '\\bAIza[\\w-]{30,}',
  '\\beyJ[\\w-]{16,}\\.[\\w.-]+', // JWT
  '\\b[a-fA-F0-9]{40,}\\b',
  '\\b\\d{4}[ -]\\d{4}[ -]\\d{4}[ -]\\d{1,7}\\b', '\\b\\d{3}-\\d{2}-\\d{4}\\b', '\\b\\d{9,19}\\b', // cards, SSNs, account numbers
].join('|'), 'g')
const LOGIN = /(\b[a-z][\w+.-]{0,20}:\/\/[^\s:/@]*:)[^\s@]+(?=@)/gi // https://user:password@host
const BEARER = /\b((?:bearer|basic)\s+)[\w.~+/=-]{12,}/gi
// API_TOKEN=..., "password": "...", secret is ...
const NAMED = /(?<![\w-])([\w-]{0,40}?(?:password|passwd|passcode|passphrase|token|api[ _-]?key|secret|access[_-]?key|private[_-]?key|credential)[\w-]{0,40}["'`]?\s*(?:\bis\b|:|=)\s*)(?:"[^"\n]+"|'[^'\n]+'|`[^`\n]+`|[^\s"'`,;]+)/gi
// a long run of mixed letters and digits is more likely a key than a word
const RANDOM = /(?<![\w/+-])(?=[\w+/-]*[a-z])(?=[\w+/-]*[A-Z])(?=[\w+/-]*\d)[A-Za-z0-9+_-]{32,}={0,2}(?![\w/])/g

// the home folder in any spelling: on Windows C:\\Users\\me, c:/Users/me and the doubled slashes in JSON
const home = HOME.length > 3 ? new RegExp(HOME.split(/[\\/]/).map(esc).join(/^[a-z]:/i.test(HOME) ? '[\\\\/]+' : '/') + '(?![\\w-])', /^[a-z]:/i.test(HOME) ? 'gi' : 'g') : null

/** names: the names of hidden projects, which may be mentioned in other chats. */
export function makeMask(names = []) {
  const list = names.map((n) => String(n).trim()).filter((n) => n.length > 3).sort((a, b) => b.length - a.length)
  const hidden = list.length ? new RegExp(`(?<!\\w)(?:${list.map(esc).join('|')})(?!\\w)`, 'gi') : null
  return (s) => {
    let t = String(s ?? '').slice(0, 400_000) // more than any caller shows
      .replace(LOGIN, '$1[hidden]').replace(BEARER, '$1[hidden]').replace(NAMED, '$1[hidden]').replace(KEYS, '[hidden]').replace(RANDOM, '[hidden]')
    if (hidden) t = t.replace(hidden, '[hidden project]')
    return home ? t.replace(home, '~') : t
  }
}
