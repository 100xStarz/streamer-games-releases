import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { BATCH_MAX, drawn, isBlank, packed, pointCount, POINTS_MAX, pointText, STROKES_MAX, visible } from '../src/games/eingeschult/ink.ts'
import { Pad } from '../src/games/eingeschult/pad.ts'
import { Eingeschult, FINALE_QUESTIONS, LIVES, QUESTIONS, SUBJECTS } from '../src/games/eingeschult/rules.ts'
import type { Bank, EingeschultView } from '../src/games/eingeschult/rules.ts'
import { Host } from '../src/net/host.ts'
import type { ToClient } from '../src/net/protocol.ts'
import { BaseClient, dice, NAMES, RUBBISH } from './client.ts'

/** What no message may be longer than, in either direction. */
const BYTES = 16_300
const line = (x = 100, y = 100, ink = 0) => `${ink}0${pointText(x, y)}${pointText(x + 50, y + 50)}`

let phaseNow = () => ''
/** In which phase the game was when the host sent this. */
const phaseOf = new WeakMap<ToClient, string>()
class Client extends BaseClient {
  override send(m: ToClient) {
    super.send(m)
    phaseOf.set(this.got.at(-1)!, phaseNow())
    assert.ok(Buffer.byteLength(JSON.stringify(m)) <= BYTES)
  }
  get game() { return this.state.view.game as EingeschultView }
  of(p: Client) { return this.game.pupils.find((x) => x.id === p.id)! }
  draw(...text: unknown[]) { this.act('draw', { id: this.game.mine, text }) }
  /** What this player's app shows for this canvas. */
  ink(name: string | null) {
    assert.ok(name)
    const parts = this.got.filter((m) => m.t === 'picture' && m.name === name) as Extract<ToClient, { t: 'picture' }>[]
    return parts.slice(Math.max(0, parts.findLastIndex((m) => !m.at))).map((m) => m.data).join('')
  }
}

// Every answer is a word that is nowhere else, so a leak is easy to see.
const made: Bank = {
  questions: Array.from({ length: 13 }, (_, g) => SUBJECTS.flatMap((subject) => [1, 2, 3].map((n) => ({ id: `${g + 1}-${subject}-${n}`, grade: g + 1, subject, question: `Frage ${g + 1} ${subject} ${n}?`, answer: `GEHEIM-${g + 1}-${subject}-${n}`, accepted: [`GEHEIM-auch-${n}`] })))).flat(),
  finale: Array.from({ length: 240 }, (_, n) => ({ id: `f${n}`, question: `Kurz ${n}?`, answer: `GEHEIM-f${n}`, accepted: [] })),
}

let random: () => number
beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  random = dice(1)
  mock.method(Math, 'random', () => random())
})
afterEach(() => { mock.timers.reset(); mock.restoreAll() })

/** The first person is the host and plays, the last one directs. */
function table(players: number, bank = made) {
  const host = new Host('ABC234', { load: () => [], save() {} })
  const all = NAMES.slice(0, players + 1).map((n) => new Client(host, n))
  const director = all.pop()!
  const [anna, ben, cem] = all as [Client, Client, Client]
  host.receive(anna, { t: 'game', id: 'eingeschult' })
  host.receive(anna, { t: 'director', id: director.id })
  host.receive(anna, { t: 'start' })
  const inner = host as unknown as { game: Eingeschult; asked: ConstructorParameters<typeof Eingeschult>[0]; broadcast(): void }
  inner.game = new Eingeschult(inner.asked, () => inner.broadcast(), bank)
  phaseNow = () => (inner.game as unknown as { phase: string })?.phase
  return { host, inner, all, director, anna, ben, cem, back: (name: string) => new Client(host, name) }
}
type T = ReturnType<typeof table>

/** Up to the first question. */
function started(players: number, bank = made) {
  const t = table(players, bank)
  t.director.act('begin')
  assert.deepEqual([t.anna.game.phase, t.anna.game.grade], ['class', 1])
  mock.timers.tick(2_600)
  assert.equal(t.anna.game.phase, 'question')
  return t
}
const collect = () => mock.timers.tick(500)
/** Everyone who is in writes something, and the director marks it. Those in `wrong` were wrong. */
function play({ all, director }: T, wrong: Client[] = []) {
  for (const c of all) if (c.game.mine) { c.draw(line()); c.act('done') }
  collect()
  assert.equal(director.game.phase, 'marking')
  for (const c of all) if (director.of(c)?.sheet) director.act('mark', { id: c.id, value: wrong.includes(c) ? 0 : 1 })
}
const next = ({ director }: T) => {
  director.act('next')
  if (director.game.phase === 'class') mock.timers.tick(2_600)
}
/** Nothing may happen, so nobody gets a new state. */
function ignored(all: Client[], run: () => void) {
  const before = all.map((c) => c.got.length)
  run()
  assert.deepEqual(all.map((c) => c.got.length), before)
}
const lives = (t: T) => t.all.map((c) => t.director.of(c).lives)

test('13 classes with four subjects each, always in the same order', () => {
  const t = started(2)
  const seen: string[] = []
  for (let n = 1; n <= QUESTIONS; n++) {
    const { grade, subject, number, question } = t.anna.game
    assert.equal(number, n)
    assert.ok(question!.text.startsWith(`Frage ${grade} ${subject}`))
    seen.push(`${grade} ${subject}`)
    play(t)
    assert.equal(t.director.game.last, n === QUESTIONS)
    next(t)
  }
  assert.deepEqual(seen, Array.from({ length: 13 }, (_, g) => SUBJECTS.map((s) => `${g + 1} ${s}`)).flat())
  // Both are still in, so both play the finale.
  assert.equal(t.anna.game.phase, 'finale')
  assert.deepEqual(t.anna.game.finale!.players.map((p) => p.id), [t.anna.id, t.ben.id])
})

test('the writing ends with the clock, half a second later for strokes on their way', () => {
  const t = started(2)
  assert.deepEqual([t.anna.game.timer?.total, t.anna.game.timer?.left], [60_000, 60_000])
  mock.timers.tick(59_999)
  assert.equal(t.anna.game.closed, false)
  mock.timers.tick(1)
  assert.deepEqual([t.anna.game.phase, t.anna.game.closed], ['question', true])
  t.anna.draw(line())
  ignored(t.all, () => t.anna.act('done'))
  mock.timers.tick(499)
  t.anna.draw(line(300, 300))
  const name = t.anna.game.mine
  mock.timers.tick(1)
  assert.equal(t.anna.game.phase, 'marking')
  assert.equal(t.ben.ink(t.ben.of(t.anna).sheet), packed([line(), line(300, 300)]))
  // Too late, for this question and for the next one.
  ignored(t.all, () => t.anna.act('draw', { id: name, text: [line()] }))
  t.director.act('mark', { id: t.anna.id, value: 1 })
  next(t)
  ignored(t.all, () => t.anna.act('draw', { id: name, text: [line()] }))
  play(t)
  assert.equal(t.ben.ink(t.ben.of(t.anna).sheet), line())
})

test('the writing ends at once when everyone online who is in is finished, and "Fertig" can be taken back', () => {
  const t = started(3)
  const { anna, ben, cem, director, host, all } = t
  anna.draw(line())
  anna.act('done')
  assert.equal(ben.of(anna).done, true)
  ignored(all, () => anna.draw(line()))
  anna.act('goon')
  assert.equal(ben.of(anna).done, false)
  anna.draw(line(500, 500))
  anna.act('done')
  ben.act('done')
  assert.equal(anna.game.closed, false)
  // Offline players hold nobody up.
  host.drop(cem)
  assert.equal(anna.game.closed, true)
  ignored(all, () => anna.act('goon'))
  collect()
  assert.equal(anna.game.phase, 'marking')
  assert.equal(director.ink(director.of(anna).sheet), packed([line(), line(500, 500)]))
  assert.deepEqual([anna, ben, cem].map((c) => director.of(c).mark), [null, 'wrong', 'wrong'])
})

test('marks can change until the next question, and the lives follow them', () => {
  const t = started(3)
  const { anna, ben, cem, director, all } = t
  for (const c of [anna, ben]) { c.draw(line()); c.act('done') }
  cem.draw(line(), 'x', line(200, 200, 4))
  cem.act('done')
  collect()
  // Only the eraser after everything was cleared: empty.
  assert.deepEqual(lives(t), [3, 3, 2])
  ignored(all, () => director.act('next'))
  director.act('mark', { id: anna.id, value: 0 })
  assert.deepEqual(lives(t), [2, 3, 2])
  director.act('mark', { id: anna.id, value: 1 })
  director.act('mark', { id: cem.id, value: 1 })
  assert.deepEqual(lives(t), [3, 3, 3])
  ignored(all, () => director.act('mark', { id: cem.id, value: 1 }))
  director.act('mark', { id: ben.id, value: 0 })
  assert.equal(ben.game.pupils[1]!.mark, 'wrong')
  next(t)
  assert.deepEqual(lives(t), [3, 2, 3])
  ignored(all, () => director.act('mark', { id: ben.id, value: 1 }))
})

test('three Sechsen put somebody out: no writing, no spying, and nobody waits for them', () => {
  const t = started(3)
  const { anna, ben, cem, director, all } = t
  for (let i = 0; i < LIVES; i++) {
    play(t, [anna])
    if (i === LIVES - 1) {
      // Until the next question the mark can still bring them back.
      assert.equal(ben.of(anna).out, true)
      director.act('mark', { id: anna.id, value: 1 })
      assert.equal(ben.of(anna).out, false)
      director.act('mark', { id: anna.id, value: 0 })
    }
    next(t)
  }
  assert.deepEqual([anna.game.mine, ben.of(anna).out, ben.of(anna).lives], [null, true, 0])
  ignored(all, () => {
    anna.act('draw', { id: null, text: [line()] })
    anna.act('done')
    anna.act('spy', { id: ben.id })
    ben.act('spy', { id: anna.id })
  })
  ben.act('done')
  cem.act('done')
  assert.equal(ben.game.closed, true)
  collect()
  assert.equal(ben.of(anna).sheet, null)
  assert.equal(anna.ink(anna.of(ben).sheet), '')
})

test('spying twice: a snapshot that never changes, and only the director knows of whom', () => {
  const t = started(3)
  const { anna, ben, cem, director, all } = t
  ben.draw(line(10, 10), 'x', line(20, 20))
  anna.act('spy', { id: ben.id })
  // What Ben cleared before is not in it.
  assert.equal(anna.ink(anna.game.peeks[0]!.sheet), line(20, 20))
  ben.draw(line(30, 30))
  mock.timers.tick(4_000)
  assert.equal(anna.ink(anna.game.peeks[0]!.sheet), line(20, 20))
  assert.deepEqual([cem.game.spied, cem.of(anna).spies, cem.of(anna).peeked], [{ id: anna.id, n: 1 }, 1, []])
  assert.deepEqual(director.of(anna).peeked, [ben.id])
  // An empty canvas counts too.
  anna.act('spy', { id: cem.id })
  assert.deepEqual([anna.ink(anna.game.peeks[1]!.sheet), anna.of(anna).spies, anna.game.spied!.n], ['', 0, 2])
  ignored(all, () => anna.act('spy', { id: ben.id }))
  ignored(all, () => ben.act('spy', { id: ben.id }))
  ignored(all, () => ben.act('spy', { id: director.id }))
  ben.act('done')
  ignored(all, () => ben.act('spy', { id: anna.id }))
  director.act('close')
  ignored(all, () => cem.act('spy', { id: anna.id }))
  collect()
  assert.deepEqual(anna.game.peeks, [])
})

test('a struck question costs nothing, gives back the Spicker, and another one of the same class and subject follows', () => {
  const t = started(2)
  const { anna, ben, director } = t
  play(t, [anna])
  next(t)
  const first = anna.game.question!.text
  anna.act('spy', { id: ben.id })
  anna.act('spy', { id: ben.id })
  director.act('strike')
  assert.deepEqual([anna.game.number, anna.game.subject, anna.of(anna).spies, anna.game.peeks], [2, 'Mathe', 2, []])
  const second = anna.game.question!.text
  assert.notEqual(second, first)
  assert.equal(anna.game.timer!.left, 60_000)
  // While the answers are marked as well.
  anna.act('spy', { id: ben.id })
  play(t, [anna, ben])
  assert.deepEqual(lives(t), [1, 2])
  director.act('solve')
  director.act('strike')
  assert.deepEqual([lives(t), anna.game.phase, anna.game.solution, anna.game.number], [[2, 3], 'question', null, 2])
  assert.ok(![first, second].includes(anna.game.question!.text))
})

test('a Spicker used on a question that counts does not come back', () => {
  const t = started(2)
  t.anna.act('spy', { id: t.ben.id })
  play(t)
  t.director.act('strike')
  assert.equal(t.anna.of(t.anna).spies, 2, 'struck while marking')
  t.anna.act('spy', { id: t.ben.id })
  play(t)
  next(t)
  assert.equal(t.anna.of(t.anna).spies, 1)
})

test('the director changes lives, and brings somebody back', () => {
  const t = started(3)
  const { anna, ben, director, all } = t
  ignored(all, () => director.act('life', { id: anna.id, delta: 1 }))
  for (let i = 0; i < 3; i++) director.act('life', { id: anna.id, delta: -1 })
  assert.deepEqual([ben.of(anna).out, anna.game.mine], [true, null])
  ignored(all, () => director.act('life', { id: anna.id, delta: -1 }))
  director.act('life', { id: anna.id, delta: 1 })
  assert.deepEqual([ben.of(anna).out, ben.of(anna).lives], [false, 1])
  anna.draw(line())
  // On top of a mark of this question.
  play(t, [ben])
  director.act('life', { id: ben.id, delta: 1 })
  assert.equal(anna.of(ben).lives, 3)
  director.act('mark', { id: ben.id, value: 1 })
  next(t)
  assert.equal(anna.of(ben).lives, 3)
})

test('the finale starts when one is left, and the others are ranked by the question that put them out', () => {
  const t = started(3)
  const { anna, ben, cem, director, all } = t
  for (let n = 1; n <= 5; n++) {
    play(t, n <= 3 ? [ben] : [cem])
    next(t)
  }
  director.act('life', { id: cem.id, delta: -1 })
  play(t)
  assert.equal(director.game.last, true)
  next(t)
  assert.deepEqual([director.game.phase, director.game.finale!.turn, director.game.finale!.step], ['finale', anna.id, 'ready'])
  ignored(all, () => director.act('right'))
  director.act('go')
  const texts = new Set<string>()
  for (let n = 0; n < FINALE_QUESTIONS; n++) {
    texts.add(anna.game.question!.text)
    assert.deepEqual([anna.game.answer, director.game.answer?.text.startsWith('GEHEIM')], [null, true])
    director.act(n % 4 ? 'right' : 'wrong')
  }
  assert.equal(texts.size, FINALE_QUESTIONS)
  assert.deepEqual([ben.game.finale!.step, ben.game.finale!.results.filter(Boolean).length], ['done', 15])
  director.act('next')
  assert.equal(ben.game.phase, 'over')
  assert.deepEqual(ben.game.ranking.toSorted((a, b) => b.score - a.score).map((r) => [r.id, r.right, r.out]), [[anna.id, 15, null], [cem.id, null, 6], [ben.id, null, 3]])
  director.act('again')
  assert.deepEqual([ben.game.phase, ben.game.pupils], ['setup', []])
})

test('when the last ones go out together they all play the finale, each with other questions, until the time is over', () => {
  const t = started(3)
  const { anna, ben, cem, director } = t
  for (let n = 1; n <= 3; n++) {
    play(t, [cem])
    next(t)
  }
  for (let n = 4; n <= 6; n++) {
    play(t, [anna, ben])
    next(t)
  }
  assert.deepEqual(director.game.finale!.players.map((p) => p.id), [anna.id, ben.id])
  const texts: string[] = []
  for (const c of [anna, ben]) {
    assert.equal(director.game.finale!.turn, c.id)
    director.act('go')
    assert.equal(cem.game.timer!.left, 120_000)
    for (let n = 0; n < 4; n++) {
      texts.push(cem.game.question!.text)
      director.act('right')
    }
    texts.push(cem.game.question!.text)
    mock.timers.tick(120_000)
    assert.deepEqual([cem.game.finale!.step, cem.game.question], ['done', null])
    director.act('next')
  }
  assert.equal(new Set(texts).size, 10)
  // Four right answers each: they share the place.
  assert.deepEqual([cem.game.phase, new Set(cem.game.ranking.filter((r) => r.right === 4).map((r) => r.score)).size], ['over', 1])
})

test('a finalist who is offline waits until the others have played, and nobody has to wait for them', () => {
  const t = started(3)
  const { anna, ben, cem, director, host } = t
  director.act('finale')
  assert.equal(director.game.finale!.turn, anna.id)
  director.act('go')
  mock.timers.tick(120_000)
  director.act('next')
  assert.equal(director.game.finale!.turn, ben.id)
  host.drop(ben)
  assert.equal(director.game.finale!.turn, cem.id)
  director.act('go')
  mock.timers.tick(120_000)
  director.act('next')
  assert.deepEqual([director.game.phase, director.game.finale!.turn], ['finale', null])
  const again = t.back('Ben')
  assert.equal(director.game.finale!.turn, again.id)
  host.drop(again)
  director.act('next')
  assert.equal(director.game.phase, 'over')
})

test('without a director the clock waits with the time that was left, and the canvas stays', () => {
  const t = started(2)
  const { anna, ben, director, host, back } = t
  anna.draw(line())
  mock.timers.tick(20_000)
  const old = anna.game.mine
  host.drop(director)
  assert.equal(anna.state.view.paused, true)
  assert.deepEqual(anna.game.timer, { total: 60_000, left: 40_000, running: false })
  ignored(t.all, () => anna.draw(line()))
  mock.timers.tick(300_000)
  const again = back(NAMES[2]!)
  assert.deepEqual([again.game.phase, again.game.timer!.left, again.game.timer!.running], ['question', 40_000, true])
  // A new name tells the app to go on from what the host has.
  assert.notEqual(anna.game.mine, old)
  assert.equal(anna.ink(anna.game.mine), line())
  assert.equal(again.ink(again.of(anna).sheet), line())
  anna.draw(line(200, 200))
  anna.act('done')
  ben.act('done')
  // Also in the half second after the end, and when a class begins.
  host.drop(again)
  mock.timers.tick(10_000)
  assert.equal(anna.game.phase, 'question')
  const third = back(NAMES[2]!)
  collect()
  assert.equal(third.game.phase, 'marking')
  assert.equal(third.ink(third.of(anna).sheet), packed([line(), line(200, 200)]))
})

test('the finale waits for the director as well', () => {
  const t = started(2)
  t.director.act('finale')
  t.director.act('go')
  mock.timers.tick(50_000)
  t.host.drop(t.director)
  mock.timers.tick(500_000)
  const again = t.back(NAMES[2]!)
  assert.deepEqual([again.game.finale!.step, again.game.timer!.left, again.game.timer!.total], ['run', 70_000, 120_000])
})

test('whoever drops out comes back to their canvas, lives, Spicker and what they saw', () => {
  const t = started(3)
  const { anna, ben, cem, host, back } = t
  play(t, [ben])
  next(t)
  cem.draw(line(900, 900))
  ben.act('spy', { id: cem.id })
  ben.draw(line(), line(300, 300))
  host.drop(ben)
  assert.equal(cem.game.closed, false)
  const again = back('Ben')
  assert.equal(again.ink(again.game.mine), packed([line(), line(300, 300)]))
  assert.equal(again.ink(again.game.peeks[0]!.sheet), line(900, 900))
  assert.deepEqual([again.of(again).lives, again.of(again).spies], [2, 1])
  again.draw(line(400, 400))
  t.director.act('close')
  collect()
  assert.equal(cem.ink(cem.of(again).sheet), packed([line(), line(300, 300), line(400, 400)]))
  assert.equal(anna.ink(anna.of(again).sheet), anna.ink(cem.of(again).sheet))
})

test('kicked players and a new director leave the game, latecomers watch', () => {
  const t = started(4)
  const { anna, ben, cem, director, host, all } = t
  const late = t.back('Gül')
  assert.deepEqual([late.game.mine, late.game.pupils.length], [null, 4])
  ignored([...all, late], () => { late.act('draw', { id: anna.game.mine, text: [line()] }); late.act('done'); late.act('spy', { id: anna.id }) })
  ben.act('spy', { id: cem.id })
  host.receive(anna, { t: 'kick', id: ben.id })
  assert.equal(director.game.pupils.length, 3)
  host.drop(director)
  host.receive(anna, { t: 'director', id: cem.id })
  assert.deepEqual([cem.game.pupils.map((p) => p.id), cem.game.mine, cem.game.answer !== null], [[anna.id, all[3]!.id], null, true])
  assert.equal(cem.game.timer!.running, true)
})

test('malformed and oversized strokes change nothing', () => {
  const t = started(2)
  const { anna, ben, all } = t
  const over = pointText(2001, 0), high = pointText(0, 1001)
  const bad: unknown[] = [
    undefined, null, 'x', {}, [], [null], [7], [['x']], [''], ['0'], ['00'], ['00AAA'], ['50AAAA'], ['02AAAA'], ['00AA A'], ['00AAÄA'], [`00${over}`], [`00${high}`], ['+AAAA'], ['-'], ['x', '+AAAA'], ['+'], ['xx'], ['--'],
    [line(), '-', '-'], [line(), 'kaputt'], Array(STROKES_MAX + 1).fill(line()), Array(STROKES_MAX + 1).fill('x'), [`00${'AAAA'.repeat(POINTS_MAX + 1)}`],
  ]
  for (const text of bad) {
    ignored([...all, t.director], () => anna.act('draw', { id: anna.game.mine, text }))
    assert.equal(drawn([], text), null)
  }
  // Nobody draws on somebody else's canvas, or under a wrong name.
  ignored(all, () => { ben.act('draw', { id: anna.game.mine, text: [line()] }); ben.act('draw', { text: [line()] }) })
  // All or nothing, and a full canvas takes no more.
  let strokes: string[] = []
  const long = `00${'AAAA'.repeat(1000)}`
  while (pointCount(strokes) < POINTS_MAX) strokes = drawn(strokes, [long])!
  assert.equal(drawn(strokes, [line()]), null)
  assert.ok(drawn(strokes, ['-', long]))
  let many: string[] = []
  while (many.length < STROKES_MAX) many = drawn(many, [line()])!
  assert.equal(drawn(many, ['x']), null)
})

test('nobody can do what is not theirs', () => {
  const t = started(3)
  const { anna, ben, director, all } = t
  const everyone = [...all, director]
  ignored(everyone, () => {
    for (const a of ['begin', 'next', 'close', 'mark', 'solve', 'strike', 'life', 'finale', 'go', 'right', 'wrong', 'end', 'again']) anna.act(a, { id: ben.id, value: 1, delta: -1 })
    for (const a of ['begin', 'next', 'mark', 'solve', 'go', 'right', 'wrong', 'again', 'draw', 'done', 'goon', 'spy']) director.act(a, { id: ben.id, value: 1, text: [line()] })
    for (const action of RUBBISH) for (const c of [anna, director]) t.host.receive(c, { t: 'act', action })
  })
  play(t)
  ignored(everyone, () => {
    for (const a of ['next', 'close', 'mark', 'solve', 'strike', 'done', 'goon', 'spy']) anna.act(a, { id: ben.id, value: 1 })
    for (const value of [2, '1', null, true]) director.act('mark', { id: ben.id, value })
    director.act('close')
    for (const delta of [2, 0, '1', null]) director.act('life', { id: ben.id, delta })
    for (const action of RUBBISH) for (const c of [anna, director]) t.host.receive(c, { t: 'act', action })
  })
})

test('the director gets a canvas at most every two seconds, and only if it changed', () => {
  const t = started(2)
  const { anna, ben, director } = t
  const pictures = (c: Client) => c.got.filter((m) => m.t === 'picture' && m.data).length
  const before = pictures(ben)
  for (let i = 0; i < 40; i++) {
    anna.draw(line(i, i))
    mock.timers.tick(250)
  }
  assert.ok(pictures(director) >= 4 && pictures(director) <= 5, `${pictures(director)} pictures in ten seconds`)
  assert.equal(pictures(ben), before)
  assert.equal(ben.of(anna).writing, true)
  mock.timers.tick(4_000)
  assert.equal(ben.of(anna).writing, false)
  const now = pictures(director)
  mock.timers.tick(20_000)
  assert.equal(pictures(director), now)
  assert.equal(director.ink(director.of(anna).sheet), packed(Array.from({ length: 40 }, (_, i) => line(i, i))))
})

test('nine full canvases stay below the size of a message', () => {
  const t = started(9)
  const step = `00${'AAAA'.repeat(500)}`
  for (const c of t.all) for (let i = 0; i < POINTS_MAX / 500; i++) c.draw(step)
  t.anna.act('spy', { id: t.ben.id })
  t.director.act('close')
  collect()
  for (const c of [...t.all, t.director]) for (const p of c.game.pupils) assert.equal(pointCount(c.ink(p.sheet).split(' ')), POINTS_MAX)
})

test('the pad sends small batches that make the same canvas on the host', () => {
  const roll = dice(7)
  let host: string[] = []
  let biggest = 0
  const pad = new Pad((_, steps) => {
    biggest = Math.max(biggest, Buffer.byteLength(JSON.stringify({ t: 'act', action: { a: 'draw', id: crypto.randomUUID(), text: steps } })))
    const next = drawn(host, steps)
    assert.ok(next)
    host = next
  })
  const own = () => (pad as unknown as { strokes: string[] }).strokes
  for (let game = 0; game < 30; game++) {
    pad.open(`blatt-${game}`, false)
    host = []
    const busy = game % 3 === 0
    for (let i = 0; i < 1500; i++) {
      const n = roll()
      if (n < 0.1) pad.down(roll() * 2400 - 200, roll() * 1400 - 200)
      else if (n < 0.14) pad.up()
      else if (n < 0.17) pad.undo()
      else if (n < 0.172) pad.clear()
      else if (n < 0.19) { pad.take(Math.floor(roll() * 5)); pad.widen(roll() < 0.5) }
      else for (let k = 0; k < (busy ? 40 : 1); k++) pad.move(roll() * 2400 - 200, roll() * 1400 - 200)
      if (!busy && roll() < 0.3) mock.timers.tick(125)
    }
    pad.flush()
    assert.deepEqual(host, own())
    assert.ok(pointCount(host) <= POINTS_MAX && host.length <= STROKES_MAX)
  }
  assert.ok(biggest < BATCH_MAX * 2, `${biggest} bytes`)
  pad.open(null, false)
  pad.down(1, 1)
  assert.deepEqual(own(), [])
})

test('leaks: in random full games nobody gets a canvas or a solution too early', () => {
  let finished = 0, looked = 0, checked = 0
  for (let game = 0; game < 30; game++) {
    random = dice(5000 + game)
    const roll = dice(900 + game)
    const pick = <X>(list: readonly X[]) => list[Math.floor(roll() * list.length)]!
    const t = table(2 + (game % 8))
    const { host, director } = t
    let all = [...t.all]
    const seat = new Map(all.map((c, i) => [c.id, i]))
    /** Everyone draws in a stripe of their own, so a point tells whose it is. */
    const mark = (i: number) => line(i * 200 + Math.floor(roll() * 140), Math.floor(roll() * 900), Math.floor(roll() * 4))
    const ownerOf = (data: string) => new Set(data.split(' ').filter(Boolean).flatMap((s) => (s === 'x' ? [] : [Math.floor(drawnX(s) / 200)])))
    /** What each player may have copied in this question. */
    let seen = new Map<string, string[]>()
    let question = ''
    const read = new Map<Client, number>()

    const check = () => {
      for (const c of [...all, director]) {
        const from = read.get(c) ?? 0
        read.set(c, c.got.length)
        for (const m of c.got.slice(from)) {
          const phase = phaseOf.get(m)!
          checked++
          const text = JSON.stringify(m)
          const isDirector = c === director
          if (m.t === 'picture' && !isDirector && phase !== 'marking') {
            assert.equal(phase, 'question')
            const owners = ownerOf(m.data)
            const own = owners.size === 0 || (owners.size === 1 && owners.has(seat.get(c.id)!))
            if (!own) assert.ok(seen.get(c.id)?.includes(m.data), `${phase}: a canvas that is not theirs`)
          }
          if (m.t !== 'state') continue
          const v = m.view.game as EingeschultView | null
          if (!v || isDirector) continue
          if (!v.solution) assert.ok(!text.includes('GEHEIM'), `${phase}: the solution`)
          assert.equal(v.answer, null)
          assert.ok(v.pupils.every((p) => !p.peeked.length))
          if (v.phase === 'question') {
            assert.deepEqual([v.solution, v.pupils.filter((p) => p.sheet || p.mark)], [null, []])
            // No number in the view tells whose canvas was copied.
            if (v.spied && v.spied.id !== c.id) assert.deepEqual(Object.keys(v.spied), ['id', 'n'])
          }
        }
      }
    }

    director.act('begin')
    for (let step = 0; step < 6000 && phaseNow() !== 'over'; step++) {
      const c = pick(all)
      const phase = phaseNow()
      if (phase === 'question') {
        const now = `${director.game.number} ${director.game.question?.text}`
        if (now !== question) { question = now; seen = new Map() }
        const n = roll()
        if (n < 0.5) c.draw(...Array.from({ length: 1 + Math.floor(roll() * 3) }, () => (roll() < 0.05 ? 'x' : roll() < 0.05 ? '-' : mark(seat.get(c.id)!))))
        else if (n < 0.62) {
          const other = pick(all)
          const strokes = (t.inner.game as unknown as { pupils: { id: string; strokes: string[] }[] }).pupils.find((p) => p.id === other.id)?.strokes ?? []
          const left = c.of(c)?.spies
          seen.set(c.id, [...(seen.get(c.id) ?? []), packed(visible(strokes))])
          c.act('spy', { id: other.id })
          if (c.of(c)?.spies < left) looked++
        } else if (n < 0.75) c.act('done')
        else if (n < 0.78) c.act('goon')
        else if (n < 0.8) director.act('strike')
        else if (n < 0.81) director.act('close')
        else if (n < 0.83 && c !== all[0]) {
          host.drop(c)
          const again = t.back(NAMES[seat.get(c.id)!]!)
          all = all.map((x) => (x === c ? again : x))
        } else mock.timers.tick(Math.floor(roll() * 3_000))
      } else if (phase === 'marking') {
        if (roll() < 0.3) director.act('solve')
        for (const x of all) if (roll() < 0.8) director.act('mark', { id: x.id, value: roll() < 0.75 ? 1 : 0 })
        if (roll() < 0.05) director.act('strike')
        director.act('next')
      } else if (phase === 'finale') {
        director.act(pick(['go', 'right', 'right', 'wrong', 'next']))
        if (roll() < 0.1) mock.timers.tick(10_000)
      } else mock.timers.tick(1_000)
      check()
    }
    if (phaseNow() === 'over') finished++
    check()
  }
  assert.ok(finished === 30 && looked > 100 && checked > 20_000, `${finished} games, ${looked} looks, ${checked} messages`)
})
/** The first x of a stroke. */
function drawnX(stroke: string) {
  const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  return digits.indexOf(stroke[2]!) * 64 + digits.indexOf(stroke[3]!)
}

test('blank means nothing to see: no ink, or only the eraser', () => {
  assert.deepEqual([[], [line()], [line(), 'x'], [line(1, 1, 4)], [line(), 'x', line()]].map(isBlank), [true, false, true, true, false])
})
