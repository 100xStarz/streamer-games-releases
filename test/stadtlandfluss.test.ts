import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { categories, essence } from '../src/games/stadtlandfluss/rules.ts'
import type { StadtLandFlussView } from '../src/games/stadtlandfluss/rules.ts'
import { Host } from '../src/net/host.ts'
import { BaseClient, dice, NAMES, RUBBISH } from './client.ts'

class Client extends BaseClient {
  get game() { return this.state.view.game as StadtLandFlussView }
  draft(...text: unknown[]) { this.act('draft', { text }) }
  answer(p: Client) { return this.game.review!.answers.find((a) => a.id === p.id)! }
  score(p: Client) { return this.game.players.find((x) => x.id === p.id)?.score }
}

let random: () => number
beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] })
  random = dice(1)
  mock.method(Math, 'random', () => random())
})
afterEach(() => { mock.timers.reset(); mock.restoreAll() })

function lobby(n: number) {
  const host = new Host('ABC234', { load: () => [], save() {} })
  const all = NAMES.slice(0, n).map((name) => new Client(host, name)) as [Client, Client, Client, Client, ...Client[]]
  const a = all[0]
  host.receive(a, { t: 'game', id: 'stadtlandfluss' })
  host.receive(a, { t: 'start' })
  const inner = (host as unknown as { game: { letter: string } }).game
  return { host, all, a, inner }
}

/** Three categories, and everyone may write. The letter is always S. */
function round(n: number) {
  const t = lobby(n)
  t.a.act('places', { value: 3 })
  t.a.act('shuffle')
  t.a.act('rounds', { value: 3 })
  t.a.act('begin')
  t.inner.letter = 'S'
  mock.timers.tick(2_600)
  assert.deepEqual([t.a.game.phase, t.a.game.letter], ['write', 'S'])
  /** Everyone writes this into the first field, then the time runs out. */
  const review = (...texts: string[]) => {
    texts.forEach((text, i) => t.all[i]!.draft(text, '', ''))
    mock.timers.tick(120_000)
    assert.equal(t.a.game.phase, 'review')
  }
  const points = () => t.a.game.review!.answers.map((x) => x.points)
  const states = () => t.a.game.review!.answers.map((x) => x.state)
  return { ...t, review, points, states }
}

test('everyone fills the places, and only the host removes those of others', () => {
  const { a, all: [, b, c] } = lobby(3)
  const [x, y, z] = categories.map((k) => k.id) as [string, string, string]
  assert.deepEqual([a.game.places.length, a.game.rounds, a.game.limit, a.game.fits], [6, 5, 120, false])
  b.act('pick', { id: x })
  c.act('pick', { id: x })
  c.act('pick', { id: y })
  a.act('pick', { id: z })
  assert.deepEqual(a.game.places.slice(0, 4), [{ id: x, by: b.id }, { id: y, by: c.id }, { id: z, by: a.id }, null])
  b.act('unpick', { id: y })
  assert.equal(a.game.places[1]!.id, y)
  b.act('unpick', { id: x })
  a.act('unpick', { id: y })
  assert.deepEqual(a.game.places.map((p) => p?.id ?? null), [null, null, z, null, null, null])
  b.act('shuffle')
  b.act('classic')
  assert.equal(a.game.places.filter(Boolean).length, 1)
  a.act('shuffle')
  assert.equal(new Set(a.game.places.map((p) => p!.id)).size, 6)
  assert.deepEqual(a.game.places[2], { id: z, by: a.id }, 'shuffling keeps what people picked')
  // A drawn one belongs to nobody, so anyone may remove it.
  const drawn = a.game.places[0]!
  assert.equal(drawn.by, null)
  c.act('unpick', { id: drawn.id })
  assert.equal(a.game.places[0], null)
})

test('Klassisch fills the six classics around what was picked', () => {
  const { a, all: [, b] } = lobby(2)
  a.act('classic')
  const names = () => a.game.places.map((p) => categories.find((c) => c.id === p!.id)!.name)
  assert.deepEqual(names(), ['Stadt', 'Land', 'Fluss', 'Name', 'Tier', 'Beruf'])
  const other = categories.find((c) => !names().includes(c.name))!
  a.act('unpick', { id: a.game.places[5]!.id })
  b.act('pick', { id: other.id })
  a.act('classic')
  assert.deepEqual(names(), ['Stadt', 'Land', 'Fluss', 'Name', 'Tier', other.name])
})

test('settings: 3 to 10 places, rounds and time, only by the host', () => {
  const { a, all: [, b] } = lobby(2)
  const id = categories[7]!.id
  a.act('places', { value: 10 })
  a.act('pick', { id })
  a.act('places', { value: 3 })
  assert.deepEqual(a.game.places.map((p) => p?.id ?? null), [id, null, null], 'free places go first')
  for (const value of [2, 11, 4.5, '4', null]) a.act('places', { value })
  assert.equal(a.game.places.length, 3)
  for (const p of [b, a]) {
    p.act('rounds', { value: 8 })
    p.act('limit', { value: 60 })
    if (p === b) assert.deepEqual([a.game.rounds, a.game.limit], [5, 120])
  }
  a.act('rounds', { value: 4 })
  a.act('limit', { value: 90 })
  assert.deepEqual([b.game.rounds, b.game.limit], [8, 60])
  a.act('begin')
  assert.equal(a.game.phase, 'setup', 'places are free')
  a.act('shuffle')
  a.act('begin')
  assert.equal(a.game.phase, 'draw')
})

test('two people are enough, and one is not', () => {
  assert.equal(lobby(1).a.game, null)
  const { a, all: [, b], host } = lobby(2)
  a.act('classic')
  host.drop(b)
  a.act('begin')
  assert.equal(a.game.phase, 'setup')
})

test('everyone gets the real letter with the reel, and it stays the same', () => {
  const { a, all, inner } = lobby(3)
  a.act('classic')
  a.act('begin')
  const { letter } = inner
  assert.match(letter, /^[A-PR-WZ]$/)
  assert.deepEqual(all.map((p) => [p.game.phase, p.game.letter, p.game.mine]), all.map(() => ['draw', letter, null]))
  mock.timers.tick(2_600)
  assert.deepEqual(all.map((p) => p.game.letter), all.map(() => letter))
  assert.deepEqual([a.game.phase, a.game.timer!.left, a.game.mine], ['write', 120_000, Array(6).fill('')])
})

test('no letter twice in a game, and never Q, X or Y', () => {
  const seen = new Set<string>()
  for (let seed = 0; seed < 30; seed++) {
    random = dice(seed)
    const { a } = lobby(2)
    a.act('places', { value: 3 })
    a.act('shuffle')
    a.act('rounds', { value: 10 })
    a.act('limit', { value: 60 })
    a.act('begin')
    const letters: string[] = []
    for (let n = 0; n < 10; n++) {
      mock.timers.tick(2_600)
      letters.push(a.game.letter!)
      mock.timers.tick(60_000)
      for (let k = 0; k < 4; k++) a.act('next')
    }
    assert.equal(a.game.phase, 'over')
    assert.equal(new Set(letters).size, 10)
    for (const l of letters) seen.add(l)
  }
  assert.deepEqual([...seen].sort().join(''), 'ABCDEFGHIJKLMNOPRSTUVWZ')
})

test('drafts never cause a broadcast, the others only hear how many fields are filled', () => {
  const { a, all: [, b, c] } = round(3)
  const before = c.got.length
  b.draft('Stuttgart', '', '')
  b.draft('Stuttgart', '  ', 'Spree')
  assert.equal(c.got.length, before)
  mock.timers.tick(1_000)
  assert.equal(c.got.length, before + 1)
  assert.deepEqual(c.game.players.map((p) => p.filled), [0, 2, 0])
  assert.ok(!JSON.stringify(c.got).includes('Stuttgart') && !JSON.stringify(a.got).includes('Spree'))
  assert.deepEqual(b.game.mine, ['Stuttgart', '', 'Spree'])
  // Another word in the same field is no news.
  b.draft('Stade', '', 'Spree')
  mock.timers.tick(5_000)
  assert.equal(c.got.length, before + 1)
})

test('drafts are checked: as many as there are fields, only text, not too long', () => {
  const { a, all: [, b] } = round(2)
  b.draft('Stade', 'Spanien', 'Spree')
  for (const bad of [['S'], ['S', 'S', 'S', 'S'], ['S', 'S', 7], ['S', 'S', null], ['S', 'S', 'x'.repeat(41)], ['S', 'S', ['S']]]) b.draft(...bad)
  b.act('draft', { text: 'Stade' })
  b.act('draft')
  mock.timers.tick(120_000)
  assert.deepEqual(a.answer(b).text, 'Stade')
})

test('Stopp needs every field, gives the others 5 seconds, and nothing later counts', () => {
  const { a, all: [, b, c] } = round(3)
  b.act('stop', { text: ['Stade', '', 'Spree'] })
  assert.equal(a.game.stopper, null)
  b.act('stop', { text: ['Stade', 'Spanien', ' Spree '] })
  assert.deepEqual([a.game.stopper, a.game.timer], [b.id, { total: 5_000, left: 5_000, running: true }])
  b.draft('Zu spät', '', '')
  c.act('stop', { text: ['Soest', 'Schweden', 'Saale'] })
  assert.equal(a.game.stopper, b.id)
  mock.timers.tick(4_999)
  a.draft('Siegen', '', '')
  mock.timers.tick(1)
  assert.equal(a.game.phase, 'review')
  c.draft('Schwerin', 'x', 'x')
  c.act('stop', { text: ['Schwerin', 'x', 'x'] })
  assert.deepEqual(a.game.review!.answers.map((x) => x.text), ['Siegen', 'Stade', 'Soest'])
})

test('a late Stopp never makes the round longer', () => {
  const { a, all: [, b] } = round(2)
  mock.timers.tick(117_000)
  b.act('stop', { text: ['Stade', 'Spanien', 'Spree'] })
  assert.deepEqual([a.game.stopper, a.game.timer!.left], [b.id, 3_000])
  mock.timers.tick(3_000)
  assert.equal(a.game.phase, 'review')
})

test('20 for the only valid answer, 10 for one nobody else has, 5 for the same one, else 0', () => {
  const only = round(3)
  only.review('Stade', '', 'Berlin')
  assert.deepEqual([only.states(), only.points()], [['gut', 'leer', 'buchstabe'], [20, 0, 0]])
  const mixed = round(5)
  mixed.review('Stade', 'stade', 'Soest', 'Siegen', 'Bonn')
  assert.deepEqual(mixed.points(), [5, 5, 10, 10, 0])
  const same = round(2)
  same.review('Stade', 'Stade')
  assert.deepEqual(same.points(), [5, 5])
})

test('articles, capitals, spaces, umlauts and ß do not matter', () => {
  for (const [x, y] of [['Der Straßen Hund', 'strassenhund'], ['The Sims', 'sims'], ['  EINE  Säge', 'Sage'], ['Ägypten', 'das agypten'], ['Öl', 'ol'], ['Übung', 'die UBUNG'], ['A\u0308pfel', 'Äpfel']] as const) assert.equal(essence(x), essence(y), x)
  for (const [x, y] of [['Diener', 'ner'], ['Der', ''], ['Einhorn', 'horn'], ['Theo', 'o']] as const) assert.notEqual(essence(x), essence(y), x)
  const t = round(4)
  t.inner.letter = 'A'
  t.review('Der Ägypter', 'das Auto', 'agypter', 'die')
  assert.deepEqual([t.states(), t.points()], [['gut', 'gut', 'gut', 'buchstabe'], [5, 10, 5, 0]])
})

test('doubts: more than half of the others, changeable, and points follow at once', () => {
  const t = round(5)
  const [a, b, c, d, e] = t.all as unknown as [Client, Client, Client, Client, Client]
  t.review('Stade', 'Stade', 'Quatsch', '', 'Soest')
  b.act('doubt', { id: b.id })
  a.act('doubt', { id: c.id })
  a.act('doubt', { id: d.id })
  assert.deepEqual(a.game.review!.answers.map((x) => x.doubts), [0, 0, 0, 0, 0], 'not your own, not what is invalid anyway')
  c.act('doubt', { id: a.id })
  d.act('doubt', { id: a.id })
  assert.deepEqual([a.answer(a).state, a.answer(a).doubts, a.answer(a).needed], ['gut', 2, 3], 'half is not enough')
  assert.deepEqual([c.answer(a).mine, e.answer(a).mine], [true, false])
  e.act('doubt', { id: a.id })
  assert.deepEqual([t.states()[0], t.points()], ['zweifel', [0, 10, 0, 0, 10]])
  e.act('doubt', { id: a.id })
  assert.deepEqual([t.states()[0], t.points()], ['gut', [5, 5, 0, 0, 10]])
  // Only people who are online count: two of three is more than half.
  t.host.drop(b)
  assert.deepEqual([t.states()[0], a.answer(a).needed], ['zweifel', 2])
  t.host.receive(a, { t: 'kick', id: c.id })
  assert.deepEqual([a.game.review!.answers.length, a.answer(a).state], [4, 'gut'])
})

test('with two people the other one decides', () => {
  const t = round(2)
  t.review('Stade', 'Soest')
  t.all[1].act('doubt', { id: t.a.id })
  assert.deepEqual(t.points(), [0, 20])
})

test('the host makes different answers equal and takes it back', () => {
  const t = round(5)
  const [a, b, c, d, e] = t.all as unknown as [Client, Client, Client, Client, Client]
  t.review('Stadt am Meer', 'Seestadt', 'Seestadt', 'Soest', 'Siegen')
  assert.deepEqual(t.points(), [10, 5, 5, 10, 10])
  b.act('same', { id: a.id })
  assert.equal(a.game.linking, null)
  a.act('same', { id: a.id })
  assert.deepEqual([a.game.linking, b.game.linking], [a.id, null])
  a.act('same', { id: a.id })
  assert.deepEqual([a.game.linking, t.points()], [null, [10, 5, 5, 10, 10]], 'a second click on the same one stops')
  a.act('same', { id: a.id })
  a.act('same', { id: b.id })
  assert.deepEqual([t.points(), a.answer(a).linked, a.answer(d).linked], [[5, 5, 5, 10, 10], true, false])
  a.act('same', { id: d.id })
  a.act('same', { id: e.id })
  assert.deepEqual(t.points(), [5, 5, 5, 5, 5])
  a.act('same', { id: c.id })
  assert.deepEqual(t.points(), [10, 5, 5, 5, 5], 'undone, and the other pair stays')
  a.act('same', { id: e.id })
  assert.deepEqual(t.points(), [10, 5, 5, 10, 10])
})

test('one category after the other, then the standings, then the next letter', () => {
  const t = round(2)
  const { a, all: [, b] } = t
  a.draft('Stade', 'Spanien', '')
  b.draft('Soest', '', '')
  mock.timers.tick(120_000)
  assert.ok(!JSON.stringify(b.game).includes('Spanien'), 'the next category is not there yet')
  b.act('doubt', { id: a.id })
  b.act('next')
  assert.equal(a.game.review!.category, 0)
  a.act('next')
  assert.deepEqual([a.game.review!.category, a.score(a), a.score(b)], [1, 0, 20])
  assert.equal(a.answer(a).doubts, 0, 'doubts start over')
  a.act('next')
  a.act('next')
  assert.deepEqual([a.game.phase, a.score(a), a.score(b), a.game.letter], ['standings', 20, 20, null])
  a.act('next')
  assert.deepEqual([a.game.phase, a.game.round], ['draw', 2])
  for (let n = 0; n < 2; n++) {
    mock.timers.tick(2_600)
    mock.timers.tick(120_000)
    for (let k = 0; k < 4; k++) a.act('next')
  }
  assert.deepEqual([a.game.phase, a.score(a)], ['over', 20])
  a.act('again')
  assert.deepEqual([a.game.phase, a.game.rounds, a.game.places.filter(Boolean).length], ['setup', 3, 3])
  a.act('begin')
  assert.deepEqual([a.game.phase, a.score(a)], ['draw', 0])
})

test('latecomers join with 0 points in the next round', () => {
  const t = round(2)
  t.a.draft('Stade', '', '')
  const late = new Client(t.host, 'Zoe')
  assert.deepEqual([late.game.mine, late.game.players.at(-1)], [null, { id: late.id, score: 0, filled: null }])
  late.draft('Soest', '', '')
  late.act('stop', { text: ['a', 'b', 'c'] })
  mock.timers.tick(120_000)
  assert.equal(t.a.game.review!.answers.length, 2)
  late.act('doubt', { id: t.a.id })
  assert.equal(t.a.answer(t.a).doubts, 0)
  for (let k = 0; k < 4; k++) t.a.act('next')
  mock.timers.tick(2_600)
  assert.deepEqual([late.game.mine, late.game.players.at(-1)!.filled], [['', '', ''], 0])
})

test('someone who drops out keeps text and points, someone who is kicked is gone', () => {
  const t = round(3)
  const [a, b, c] = t.all as unknown as [Client, Client, Client]
  b.draft('Stade', 'Spa', '')
  c.draft('Soest', '', '')
  t.host.drop(b)
  mock.timers.tick(1_000)
  const back = new Client(t.host, 'Ben')
  assert.deepEqual(back.game.mine, ['Stade', 'Spa', ''])
  back.draft('Stade', 'Spanien', '')
  t.host.drop(back)
  t.host.receive(a, { t: 'kick', id: c.id })
  mock.timers.tick(119_000)
  assert.deepEqual(a.game.review!.answers.map((x) => x.text), ['', 'Stade'])
  a.act('next')
  assert.equal(a.game.review!.answers[1]!.text, 'Spanien')
  assert.deepEqual(a.game.players.map((p) => p.score), [0, 20])
})

test('nonsense changes nothing in any phase', () => {
  const t = lobby(3)
  const check = (phase: string) => {
    assert.equal(t.a.game.phase, phase)
    for (const p of t.all) for (const action of RUBBISH) {
      const before = t.a.got.length
      t.host.receive(p, { t: 'act', action })
      assert.equal(t.a.got.length, before, `${phase} ${JSON.stringify(action)?.slice(0, 80)}`)
    }
  }
  check('setup')
  t.a.act('classic')
  t.a.act('begin')
  check('draw')
  mock.timers.tick(2_600)
  check('write')
  mock.timers.tick(120_000)
  check('review')
  for (let k = 0; k < 6; k++) t.a.act('next')
  check('standings')
  t.a.act('end')
  check('over')
})

test('the clocks stop with the game', () => {
  const t = round(2)
  t.host.receive(t.a, { t: 'stop' })
  const before = t.a.got.length
  mock.timers.tick(500_000)
  assert.equal(t.a.got.length, before)
})

test('no view ever holds what others wrote before it is their category, or the letter too early', () => {
  for (let seed = 0; seed < 40; seed++) {
    random = dice(seed)
    const { a, all, host, inner } = lobby(2 + (seed % 8))
    a.act('places', { value: 3 + (seed % 8) })
    a.act('shuffle')
    a.act('rounds', { value: 3 })
    a.act('begin')
    all.push(new Client(host, 'Zoe'))
    const n = a.game.places.length
    /** Marks whose word it is and for which field. */
    const word = (p: Client, field: number) => `${inner.letter}wort-${all.indexOf(p)}-${field}-ende`
    let steps = 0
    while (a.game.phase !== 'over' && steps++ < 1500) {
      for (const p of all) {
        const v = p.game
        const text = JSON.stringify(v)
        if (v.phase === 'draw') assert.equal(v.letter, inner.letter)
        for (const [, who, field] of text.matchAll(/wort-(\d+)-(\d+)-ende/g)) {
          if (v.phase === 'write') assert.equal(all[+who!], p)
          else assert.deepEqual([v.phase, +field!], ['review', v.review!.category])
        }
      }
      const roll = random()
      const p = all[Math.floor(random() * all.length)]!
      if (a.game.phase === 'draw') mock.timers.tick(2_600)
      else if (a.game.phase === 'write') {
        const text = Array.from({ length: n }, (_, i) => (random() < 0.8 ? word(p, i) : ''))
        if (roll < 0.7) p.act('draft', { text })
        else if (roll < 0.8) p.act('stop', { text: text.map((_, i) => word(p, i)) })
        else mock.timers.tick(3_000)
      } else if (roll < 0.4) a.act('next')
      else if (roll < 0.8) p.act('doubt', { id: all[Math.floor(random() * all.length)]!.id })
      else p.act('same', { id: all[Math.floor(random() * all.length)]!.id })
    }
    assert.equal(a.game.phase, 'over')
  }
})
