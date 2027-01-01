// Checks the question files. Usage: node test/check-questions.mjs
import { readdirSync, readFileSync } from 'node:fs'
import { webpSize } from './webp.ts'

const problems = []
const FULL = {
  pictures: [8, 15], // 54 colour tasks are private: only their names and colours are in the project.
  colors: { all: 84, free: 30 }, higher: [12, 40], waves: [10, 300], places: [15, 300],
  steep: 40, // questions per level
  school: { each: 20, finale: 240 } }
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
function check(q, repeats = false) {
  const where = `${q.id}:`
  must(q.id && !ids.has(q.id), `${where} missing or duplicate id`)
  must(q.question?.trim() && q.answer?.trim(), `${where} empty field`)
  must(repeats === true || !texts.has(plain(q.question)), `${where} duplicate question`)
  must(q.question.endsWith('?'), `${where} no question mark`)
  must(q.question.length <= 120, `${where} ${q.question.length} characters`)
  must(Array.isArray(q.accepted) && q.accepted.every((a) => a.trim() && a !== q.answer), `${where} bad alternatives`)
  must(!` ${plain(q.question)} `.includes(` ${plain(q.answer)} `), `${where} the question contains the answer`)
  must(!/[\uFFFD]|Ã/.test(JSON.stringify(q)), `${where} broken umlaut`)
  ids.add(q.id)
  texts.add(plain(q.question))
}
for (const q of all) check(q)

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
    for (const q of c.questions) check(q)
  }
}

const game = new URL('../src/games/punktewand/', import.meta.url)
const { categories: pictured } = JSON.parse(readFileSync(new URL('pictures.json', game), 'utf8'))
must(pictured.length === FULL.pictures[0], `${FULL.pictures[0]} picture categories expected, found ${pictured.length}`)
for (const c of pictured) {
  must(c.questions.length === FULL.pictures[1], `${c.name}: ${c.questions.length} questions`)
  for (const v of [100, 200, 300, 400, 500]) must(c.questions.filter((q) => q.value === v).length === 3, `${c.name}: not 3 questions for ${v}`)
  const answers = c.questions.map((q) => plain(q.answer))
  answers.forEach((a, i) => must(answers.indexOf(a) === i, `${c.name}: answer used twice: ${a}`))
  // Many ask the same about another picture.
  for (const q of c.questions) check(q, true)
}
const images = pictured.flatMap((c) => c.questions.map((q) => q.image))
const credits = JSON.parse(readFileSync(new URL('images/credits.json', game), 'utf8'))
const files = readdirSync(new URL('images/', game)).filter((f) => f !== 'credits.json')
must(new Set(images).size === images.length, 'a picture is used twice')
must(files.length === images.length, `${files.length} picture files for ${images.length} questions`)
for (const name of images) {
  must(/^bild-\d{3}\.webp$/.test(name), `${name}: not a neutral name`)
  if (!files.includes(name)) { problems.push(`${name} is missing`); continue }
  const data = readFileSync(new URL(`images/${name}`, game))
  must(data.length <= 120 * 1024, `${name}: ${Math.round(data.length / 1024)} KB`)
  // A plain WebP: 14 bits each for width and height behind the start code.
  must(data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 16) === 'WEBPVP8 ', `${name}: no plain WebP`)
  const [w, h] = [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff]
  must(w <= 1280 && h <= 720 && (w >= 640 || h >= 640), `${name}: ${w}x${h}`)
  const c = credits[name]
  must(c?.author && /^(CC0|Public Domain|CC BY(-SA)? \d\.\d)$/.test(c.license) && URL.canParse(c.source) && (c.license === 'Public Domain' || URL.canParse(c.licenseUrl)), `${name}: credit missing or incomplete`)
}
must(Object.keys(credits).every((name) => files.includes(name)), 'a credit without a picture')
const readme = readFileSync(new URL('../README.txt', import.meta.url), 'utf8')
for (const [name, c] of Object.entries(credits)) must(readme.includes(`${name.slice(0, 8)}: ${c.author}, ${c.license}, ${c.source}`), `${name}: not credited in README.txt`)

const { tasks } = JSON.parse(readFileSync(new URL('colors.json', game), 'utf8'))
must(tasks.length === FULL.colors.all, `${FULL.colors.all} colour tasks expected, found ${tasks.length}`)
for (const v of [100, 200, 300, 400, 500]) {
  must(tasks.filter((t) => t.free && t.value === v).length === FULL.colors.free / 5, `not ${FULL.colors.free / 5} bundled colour tasks for ${v}`)
}
const colorCredits = JSON.parse(readFileSync(new URL('colors/credits.json', game), 'utf8'))
const colorFiles = readdirSync(new URL('colors/', game)).filter((f) => f !== 'credits.json')
must(new Set(tasks.map((t) => t.file)).size === tasks.length && new Set(tasks.map((t) => t.name)).size === tasks.length, 'a colour picture or name is used twice')
must(colorFiles.length === tasks.filter((t) => t.free).length * 3, `${colorFiles.length} colour files in the project`)
must(Object.keys(colorCredits).every((file) => tasks.some((t) => t.free && t.file === file)), 'a colour credit without a bundled task')
for (const t of tasks) {
  must(t.id && !ids.has(t.id), `${t.id}: missing or duplicate id`)
  ids.add(t.id)
  must(t.name?.trim() && t.name.length <= 40 && !/[\uFFFD]|Ã/.test(t.name + t.measured), `${t.id}: name`)
  must(/^farbe-\d{3}$/.test(t.file), `${t.id}: ${t.file} is not a neutral name`)
  must(/^#[0-9A-F]{6}$/.test(t.target), `${t.id}: target ${t.target}`)
  must((t.free ? t.source?.startsWith('https://') && URL.canParse(t.source) : t.source === 'Vom Host') && t.measured?.trim(), `${t.id}: source or what was measured is missing`)
  const mine = colorFiles.filter((f) => f.startsWith(t.file))
  if (!t.free) { must(!mine.length, `${t.id} is private, but ${mine} is in the project`); continue }
  must(mine.join() === ['grau', 'maske', 'voll'].map((kind) => `${t.file}-${kind}.webp`).join(), `${t.id}: files ${mine}`)
  const sizes = mine.map((f) => {
    const data = readFileSync(new URL(`colors/${f}`, game))
    must(data.length <= 120 * 1024, `${f}: ${Math.round(data.length / 1024)} KB`)
    const size = webpSize(data)
    must(size && Math.max(...size) <= 640 && Math.max(...size) >= 320, `${f}: no plain WebP or ${size}`)
    return String(size)
  })
  must(new Set(sizes).size === 1, `${t.id}: different sizes`)
  const c = colorCredits[t.file]
  must(c?.author && /^(CC0|Public Domain|CC BY(-SA)? \d\.\d)$/.test(c.license) && c.source === t.source && (c.license === 'Public Domain' || URL.canParse(c.licenseUrl)), `${t.id}: credit missing or incomplete`)
  must(c && readme.includes(`${t.file}: ${c.author}, ${c.license}, ${c.source}`), `${t.id}: not credited in README.txt`)
}

const columnIds = [...categories, ...pictured, ...topics.flatMap((t) => t.categories)].map((c) => c.id)
must(columnIds.length === 362 && new Set(columnIds).size === 362, '362 columns with ids of their own expected')

const wackel = JSON.parse(readFileSync(new URL('../src/games/wackelkandidat/questions.json', import.meta.url), 'utf8')).questions
must(wackel.length === 1500, `1500 Wackelkandidat questions expected, found ${wackel.length}`)
for (const level of ['easy', 'medium', 'hard']) {
  const n = wackel.filter((q) => q.level === level).length
  must(n === 500, `${level}: ${n} questions`)
}
const authors = wackel.filter((q) => q.topic === 'Bücher' && /\bschrieb|Autor|Schriftsteller|Dichter|verfasst|sammelte/.test(q.question)).length
must(authors <= 5, `${authors} questions ask for an author, 5 at most`)
for (const q of wackel) {
  must(['easy', 'medium', 'hard'].includes(q.level) && q.topic?.trim(), `${q.id}: no level or topic`)
  check(q)
}

const read = (name) => JSON.parse(readFileSync(new URL(`../src/games/${name}`, import.meta.url), 'utf8'))
const own = (list, what) => {
  const seen = new Set()
  for (const x of list) {
    must(typeof x === 'string' && x.trim() === x && x, `${what}: empty or with spaces around it: ${x}`)
    must(!seen.has(plain(x)), `${what} used twice: ${x}`)
    seen.add(plain(x))
  }
}
/** Broken letters, and the usual words written with ae, oe, ue or ss instead of the real letter. */
const german = (text, where) => must(!/[\uFFFD]|Ã|\b(fuer|ueber|koenn|moeg|groess|hoeh|schoen|gruen|muess|spaet|laeng|staerk|waer|haess|suess|strasse|gross|heiss|weiss|tuer|kueche|getraenk|gemuese|baeck|kaese|broet)/i.test(text), `${where}: umlaut? ${text}`)

const higher = read('hoehertiefer/items.json').categories
must(higher.length === FULL.higher[0], `${FULL.higher[0]} Höher oder Tiefer categories expected, found ${higher.length}`)
own(higher.map((c) => c.id), 'id')
own(higher.map((c) => c.name), 'category')
own(higher.flatMap((c) => c.items.map((i) => i.id)), 'item id')
for (const c of higher) {
  must(c.items.length >= FULL.higher[1], `${c.name}: ${c.items.length} items`)
  must(c.question.endsWith('?') && c.unit && c.metric, `${c.name}: question, unit or metric missing`)
  own(c.items.map((i) => i.name), c.name)
  for (const i of c.items) {
    must(Number.isFinite(i.value) && i.value > 0, `${i.id}: value ${i.value}`)
    must(Number.isInteger(i.year) && i.year >= 1990 && i.year <= new Date().getFullYear(), `${i.id}: year ${i.year}`)
    must(i.source.startsWith('https://') && URL.canParse(i.source), `${i.id}: source ${i.source}`)
    must(i.unit === c.unit, `${i.id}: unit ${i.unit}`)
    must(i.name.length <= 40, `${i.id}: ${i.name.length} characters`)
    german(i.name, i.id)
  }
  const pairs = c.items.flatMap((a, n) => c.items.slice(n + 1).map((b) => Math.abs(a.value - b.value) >= 0.05 * Math.max(a.value, b.value)))
  const apart = pairs.filter(Boolean).length / pairs.length
  must(apart >= 0.8, `${c.name}: only ${Math.round(apart * 100)} % of the pairs are 5 % apart`)
}

const waves = read('gleichewelle/topics.json').groups
const wave = waves.flatMap((g) => g.topics)
must(waves.length === FULL.waves[0] && wave.length === FULL.waves[1], `${FULL.waves.join(' groups and ')} topics expected, found ${waves.length} and ${wave.length}`)
own(wave.map((x) => x.id), 'topic id')
own(wave.map((x) => x.name), 'topic')
for (const x of wave) {
  must(x.low?.trim() && x.high?.trim() && plain(x.low) !== plain(x.high), `${x.id}: needs two poles`)
  must(x.name.length <= 40 && x.low.length <= 28 && x.high.length <= 28, `${x.id}: too long`)
  german(`${x.name} ${x.low} ${x.high}`, x.id)
}

const lists = read('stadtlandfluss/categories.json').groups
const places = lists.flatMap((g) => g.categories)
must(lists.length === FULL.places[0] && places.length === FULL.places[1], `${FULL.places.join(' groups and ')} categories expected, found ${lists.length} and ${places.length}`)
own(places.map((x) => x.id), 'category id')
own(places.map((x) => x.name), 'category')
for (const name of ['Stadt', 'Land', 'Fluss', 'Name', 'Tier', 'Beruf']) must(places.some((x) => x.name === name), `${name} is missing for "Klassisch"`)
for (const x of places) {
  must(x.name.length <= 28, `${x.id}: ${x.name.length} characters`)
  german(x.name, x.id)
}

const steep = read('steilkurve/questions.json').questions
must(steep.length === 15 * FULL.steep, `${15 * FULL.steep} Steilkurve questions expected, found ${steep.length}`)
own(steep.map((q) => q.id), 'Steilkurve id')
for (const q of steep) {
  must(!texts.has(plain(q.question)), `${q.id}: duplicate question`)
  texts.add(plain(q.question))
  must(q.question.trim() === q.question && q.question.endsWith('?') && q.question.length <= 120, `${q.id}: ${q.question}`)
  must(q.topic?.trim() && Number.isInteger(q.level) && q.wrong?.length === 3, `${q.id}: topic, level or wrong answers`)
  const answers = [q.answer, ...q.wrong]
  // Not plain(): #, @ and .jpg are answers too.
  must(new Set(answers.map((a) => a.toLowerCase())).size === 4 && answers.every((a) => a.trim() === a && a && a.length <= 32), `${q.id}: answers ${answers}`)
  must(!answers.some((a) => /^(alle|keine)( |$)|WWM|Wer wird Mill/i.test(a)), `${q.id}: no real answer`)
  must(!` ${plain(q.question)} `.includes(` ${plain(q.answer)} `), `${q.id}: the question contains the answer`)
  german([q.topic, q.question, ...answers].join(' '), q.id)
}
for (let level = 1; level <= 15; level++) {
  const here = steep.filter((q) => q.level === level)
  must(here.length === FULL.steep, `level ${level}: ${here.length} questions`)
  const topics = Map.groupBy(here, (q) => q.topic)
  for (const [topic, list] of topics) must(list.length <= Math.max(1, 0.15 * FULL.steep), `level ${level}: ${list.length} questions about ${topic}`)
}
const longest = steep.filter((q) => q.wrong.every((w) => w.length < q.answer.length)).length
must(longest <= 0.4 * steep.length, `the right answer is the longest in ${longest} of ${steep.length} Steilkurve questions`)

const { questions: school, finale } = read('eingeschult/questions.json')
const subjects = ['Deutsch', 'Mathe', 'Sachunterricht', 'Naturwissenschaften']
for (let grade = 1; grade <= 13; grade++) for (const subject of subjects) {
  const here = school.filter((q) => q.grade === grade && q.subject === subject).length
  must(here === FULL.school.each, `Klasse ${grade}, ${subject}: ${here} questions`)
}
must(finale.length === FULL.school.finale, `${finale.length} questions for the finale`)
must(school.length === 52 * FULL.school.each, `${school.length} Eingeschult questions with a wrong class or subject among them`)
for (const q of [...school, ...finale]) {
  check(q)
  must(q.answer.length <= 60, `${q.id}: answer with ${q.answer.length} characters`)
  german([q.question, q.answer, ...q.accepted].join(' '), q.id)
}

console.log(problems.length ? problems.join('\n') : `PASS ${higher.flatMap((c) => c.items).length} items in ${higher.length} categories, ${wave.length} topics, ${places.length} Stadt Land Fluss categories, ${all.length} Punktewand questions in ${categories.length} categories, ${topics.length} topics with 90 questions each, ${wackel.length} Wackelkandidat questions, ${steep.length} Steilkurve questions, ${school.length + finale.length} Eingeschult questions`)
process.exit(problems.length ? 1 : 0)
