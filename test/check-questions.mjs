// Checks the question files. Usage: node test/check-questions.mjs
import { readFileSync } from 'node:fs'

const problems = []
const must = (ok, text) => ok || problems.push(text)
const plain = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const { categories } = JSON.parse(readFileSync(new URL('../src/games/punktewand/questions.json', import.meta.url), 'utf8'))
const all = categories.flatMap((c) => c.questions.map((q) => ({ ...q, category: c.name })))

must(categories.length === 30, `30 categories expected, found ${categories.length}`)
must(all.length === 750, `750 questions expected, found ${all.length}`)
for (const c of categories) {
  must(c.id && c.name, 'category without id or name')
  must(c.name.split(/[\s-]/).every((w) => w.length <= 14), `${c.name}: too long for a board column`)
  for (const v of [100, 200, 300, 400, 500]) {
    const n = c.questions.filter((q) => q.value === v).length
    must(n === 5, `${c.name}: ${n} questions for ${v}`)
  }
  const answers = c.questions.map((q) => plain(q.answer))
  answers.forEach((a, i) => must(answers.indexOf(a) === i, `${c.name}: answer used twice: ${a}`))
}

const ids = new Set()
const texts = new Set()
function check(q) {
  const where = `${q.id}:`
  must(q.id && !ids.has(q.id), `${where} missing or duplicate id`)
  must(q.question?.trim() && q.answer?.trim(), `${where} empty field`)
  must(!texts.has(plain(q.question)), `${where} duplicate question`)
  must(q.question.endsWith('?'), `${where} no question mark`)
  must(q.question.length <= 120, `${where} ${q.question.length} characters`)
  must(Array.isArray(q.accepted) && q.accepted.every((a) => a.trim() && a !== q.answer), `${where} bad alternatives`)
  must(!` ${plain(q.question)} `.includes(` ${plain(q.answer)} `), `${where} the question contains the answer`)
  must(!/[\uFFFD]|Ã/.test(JSON.stringify(q)), `${where} broken umlaut`)
  ids.add(q.id)
  texts.add(plain(q.question))
}
all.forEach(check)

const { topics } = JSON.parse(readFileSync(new URL('../src/games/punktewand/topics.json', import.meta.url), 'utf8'))
const topicIds = new Set(topics.map((t) => t.id))
must(topicIds.size === topics.length && !topicIds.has('mix'), 'duplicate topic id')
for (const t of topics) {
  must(t.id && t.name && t.group, `${t.id}: no name or group`)
  must(t.categories.length === 6, `${t.name}: ${t.categories.length} columns`)
  const answers = t.categories.flatMap((c) => c.questions.map((q) => plain(q.answer)))
  answers.forEach((a, i) => must(answers.indexOf(a) === i, `${t.name}: answer used twice: ${a}`))
  for (const c of t.categories) {
    must(c.name.split(/[\s-]/).every((w) => w.length <= 14), `${t.name}, ${c.name}: too long for a board column`)
    must(c.questions.map((q) => q.value).join() === '100,100,100,200,200,200,300,300,300,400,400,400,500,500,500', `${t.name}, ${c.name}: wrong values`)
    c.questions.forEach(check)
  }
}

const columnIds = [...categories, ...topics.flatMap((t) => t.categories)].map((c) => c.id)
must(columnIds.length === 354 && new Set(columnIds).size === 354, '354 columns with ids of their own expected')

const wackel = JSON.parse(readFileSync(new URL('../src/games/wackelkandidat/questions.json', import.meta.url), 'utf8')).questions
must(wackel.length === 700, `700 Wackelkandidat questions expected, found ${wackel.length}`)
for (const level of ['easy', 'medium', 'hard']) {
  const n = wackel.filter((q) => q.level === level).length
  must(n === 233 || n === 234, `${level}: ${n} questions`)
}
for (const q of wackel) {
  must(['easy', 'medium', 'hard'].includes(q.level) && q.topic?.trim(), `${q.id}: no level or topic`)
  check(q)
}

console.log(problems.length ? problems.join('\n') : `PASS ${all.length} Punktewand questions in ${categories.length} categories, ${topics.length} topics with 90 questions each, ${wackel.length} Wackelkandidat questions`)
process.exit(problems.length ? 1 : 0)
