import { writeFileSync } from 'node:fs'
import { MAX } from '@duck/contracts/parse'
import { reasonParts, words } from '@duck/contracts/words'

const linked = 'a'.repeat(MAX.short - 1) + '-b'
const flexible = ['ここで待つ!', '在这里等。', 'รอตรงนี้!']
const cases = [
  'Go-around, now!', "Don't clear/peek it.", 'Wait (3s) then go.', '...', 'Cafe\u0301!',
  '"Wait" \u201cGo\u201d \u2018Don\u2019t\u2019 \'peek\'', 'Wait, WAIT! wait.', '\u0301',
  'Go\u200baround\u00a0then\ufeffwait.', 'a'.repeat(MAX.short) + '!', linked, linked + ' go!',
  'a'.repeat(MAX.short - 1) + '\u{10428}', ...flexible,
].map(sentence => ({
  sentence, flexible: flexible.includes(sentence), words: words(sentence),
  keys: [...new Set(reasonParts(sentence).map(p => p.key).filter(key => key && key.length <= MAX.short))],
}))

const json = JSON.stringify({ madeUp: true, cases }, null, 2)
const escaped = json.replace(/[\u00a0\u200b\u2018\u2019\u201c\u201d\ufeff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
writeFileSync('content/made-up/reason-words.json', escaped + '\n')
