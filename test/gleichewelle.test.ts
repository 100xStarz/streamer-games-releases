import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { JOKERS, objection, SCALE } from '../src/games/gleichewelle/rules.ts'
import type { GleicheWelleView, Joker } from '../src/games/gleichewelle/rules.ts'
import bank from '../src/games/gleichewelle/topics.json' with { type: 'json' }
import { Host } from '../src/net/host.ts'
import { BaseClient, dice, NAMES, RUBBISH } from './client.ts'

class Client extends BaseClient {
  get game() { return this.state.view.game as GleicheWelleView }
}
const topics = bank.groups.flatMap((g) => g.topics)
// Breaks no rule with any topic.
const CLUE = 'Xylophon'

let random: () => number
beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  random = dice(1)
  mock.method(Math, 'random', () => random())
})
afterEach(() => { mock.timers.reset(); mock.restoreAll() })

function lobby(n: number, storage = { load: (): string[] => [], save(_: string[]) {} }) {
  const host = new Host('ABC234', storage)
  const all = NAMES.slice(0, n).map((name) => new Client(host, name)) as [Client, Client, Client, Client, ...Client[]]
  const a = all[0]
  host.receive(a, { t: 'game', id: 'gleichewelle' })
  host.receive(a, { t: 'start' })
  return { host, all, a }
}

/** Teams by the seats: '0011' puts the first two into the first team. */
function round(plan: string, turns = 4) {
  const t = lobby(plan.length)
  const { a, all, host } = t
  const inner = (host as unknown as { game: { number: number; teams: { score: number }[] } }).game
  a.act('teams', { value: Math.max(...[...plan].map((c) => +c + 1)) })
  all.forEach((p, i) => p.act('team', { id: p.id, value: +plan[i]! }))
  a.act('turns', { value: turns })
  a.act('begin')
  assert.equal(a.game.phase, 'clue')
  const giver = () => all.find((p) => p.id === a.game.giver)!
  const guessers = () => all.filter((p) => p.game.role === 'guesser' && p.state.view.players.find((x) => x.id === p.id)!.connected)
  const clue = (text = CLUE) => giver().act('clue', { text: [text] })
  const mark = (value: number) => guessers()[0]!.act('mark', { value })
  const lock = () => { for (const p of guessers()) p.act('confirm') }
  /** Sets the number, gives a clue and puts the marker so far away. */
  const turn = (off: number, joker?: Joker) => {
    inner.number = 5
    clue()
    if (joker) guessers()[0]!.act('joker', { id: joker })
    mark(5 + off)
    lock()
    assert.equal(a.game.phase, 'reveal')
    const { points } = a.game
    a.act('next')
    return points
  }
  const scores = () => a.game.teams.map((x) => x.score)
  return { ...t, inner, giver, guessers, clue, mark, lock, turn, scores }
}

test('four people, two in every team', () => {
  assert.equal(lobby(3).a.game, null)
  const { a, all: [, b, c, d] } = lobby(4)
  assert.deepEqual([a.game.phase, a.game.turns, a.game.fits], ['setup', 6, false])
  for (const [p, value] of [[a, 0], [b, 0], [c, 0], [d, 1]] as const) p.act('team', { id: p.id, value })
  a.act('begin')
  assert.equal(a.game.phase, 'setup')
  c.act('team', { id: c.id, value: 1 })
  b.act('begin')
  b.act('turns', { value: 8 })
  assert.deepEqual([a.game.phase, a.game.turns, a.game.fits], ['setup', 6, true])
  a.act('turns', { value: 5 })
  a.act('turns', { value: 8 })
  a.act('begin')
  assert.deepEqual([a.game.phase, a.game.turns, a.game.lap], ['clue', 8, 1])
})

test('points: exact 3, one off 1, two off 0, more minus 2, and scores can be negative', () => {
  const t = round('0011')
  assert.deepEqual([0, 1, -1, 2, -2, 3, -4].map((off) => t.turn(off)), [3, 1, 1, 0, 0, -2, -2])
  assert.deepEqual(t.scores(), [3 + 1 + 0 - 2, 1 + 0 - 2])
})

test('no marker when the time is up counts as far off, and one that lies there counts', () => {
  const t = round('0011')
  t.clue()
  assert.deepEqual(t.a.game.timer, { total: 90_000, left: 90_000, running: true })
  mock.timers.tick(90_000)
  assert.deepEqual([t.a.game.phase, t.a.game.points, t.a.game.marker], ['reveal', -2, null])
  t.a.act('next')
  t.inner.number = 4
  t.clue()
  t.mark(4)
  mock.timers.tick(89_999)
  assert.equal(t.a.game.phase, 'guess')
  mock.timers.tick(1)
  assert.deepEqual([t.a.game.phase, t.a.game.points], ['reveal', 3])
  // Without a click nothing goes on.
  mock.timers.tick(600_000)
  assert.equal(t.a.game.phase, 'reveal')
})

test('the marker locks when all guessers who are online confirm, and moving it clears them', () => {
  const t = round('000011')
  t.clue()
  const [x, y, z] = t.guessers() as [Client, Client, Client]
  x.act('confirm')
  assert.deepEqual(t.a.game.confirmed, [], 'nothing to confirm yet')
  x.act('mark', { value: 3 })
  x.act('confirm')
  y.act('confirm')
  assert.deepEqual(t.a.game.confirmed, [x.id, y.id])
  z.act('mark', { value: 4 })
  assert.deepEqual(t.a.game.confirmed, [])
  for (const bad of [0, 11, 2.5, '4', null, 4]) z.act('mark', { value: bad })
  t.giver().act('mark', { value: 9 })
  t.giver().act('confirm')
  t.all[5]!.act('mark', { value: 9 })
  assert.deepEqual([t.a.game.marker, t.a.game.confirmed], [4, []])
  x.act('confirm')
  y.act('confirm')
  assert.equal(t.a.game.phase, 'guess')
  t.host.drop(z)
  assert.equal(t.a.game.phase, 'reveal')
})

test('who knows the number: giver and other teams, never the guessers or someone who watches', () => {
  const t = round('0011')
  const watcher = new Client(t.host, 'Zoe')
  const knows = () => [...t.all, watcher].map((p) => p.game.number !== null)
  assert.deepEqual(knows(), [true, false, true, true, false])
  t.clue()
  assert.deepEqual(knows(), [true, false, true, true, false])
  t.mark(1)
  t.lock()
  assert.deepEqual(knows(), [true, true, true, true, true])
  watcher.act('next')
  assert.equal(t.a.game.phase, 'reveal')
})

test('Risiko: exact 6, anything else minus 3, also when nobody sets the marker', () => {
  const t = round('0011')
  assert.equal(t.turn(0, 'risiko'), 6)
  assert.equal(t.turn(1, 'risiko'), -3)
  const again = round('0011')
  again.clue()
  again.guessers()[0]!.act('joker', { id: 'risiko' })
  mock.timers.tick(90_000)
  assert.equal(again.a.game.points, -3)
})

test('Schere: two wrong numbers go, never the right one, and the marker with them', () => {
  for (let seed = 0; seed < 50; seed++) {
    random = dice(seed)
    const t = round('0011')
    t.clue()
    const [g] = t.guessers() as [Client]
    const marker = SCALE.find((n) => n !== t.inner.number)!
    g.act('mark', { value: marker })
    g.act('joker', { id: 'schere' })
    const { removed } = g.game
    assert.equal(new Set(removed).size, 2)
    assert.ok(!removed.includes(t.inner.number))
    assert.equal(g.game.marker, removed.includes(marker) ? null : marker)
    g.act('mark', { value: removed[0] })
    assert.notEqual(g.game.marker, removed[0])
  }
})

test('Zweite Chance: same number, new topic, new clue, both clocks from the start', () => {
  const t = round('0011')
  t.clue()
  const { number } = t.inner
  const before = t.a.game.topic!.name
  t.mark(2)
  mock.timers.tick(50_000)
  t.guessers()[0]!.act('joker', { id: 'zweite' })
  const g = t.giver()
  assert.deepEqual([g.game.phase, g.game.number, g.game.clue, g.game.marker, g.game.timer!.left], ['clue', number, null, null, 60_000])
  assert.notEqual(g.game.topic!.name, before)
  t.clue()
  assert.equal(g.game.timer!.left, 90_000)
  // The one joker of this turn is gone.
  t.guessers()[0]!.act('joker', { id: 'risiko' })
  assert.deepEqual([g.game.joker, g.game.teams[0]!.used], ['zweite', ['zweite']])
})

test('every joker once per team and game, one per turn, only for the guessers before locking', () => {
  const t = round('0011')
  t.guessers()[0]!.act('joker', { id: 'risiko' })
  assert.deepEqual(t.a.game.teams[0]!.used, [], 'not before the clue')
  t.clue()
  t.giver().act('joker', { id: 'risiko' })
  t.all[2].act('joker', { id: 'risiko' })
  assert.deepEqual(t.a.game.teams[0]!.used, [])
  t.mark(1)
  t.guessers()[0]!.act('joker', { id: 'risiko' })
  t.guessers()[0]!.act('joker', { id: 'schere' })
  assert.deepEqual(t.a.game.teams[0]!.used, ['risiko'])
  t.lock()
  t.a.act('next')
  t.turn(0)
  t.clue()
  t.guessers()[0]!.act('joker', { id: 'risiko' })
  assert.equal(t.a.game.joker, null, 'used up')
  t.guessers()[0]!.act('joker', { id: 'schere' })
  assert.deepEqual([t.a.game.joker, t.a.game.teams.map((x) => x.used)], ['schere', [['risiko', 'schere'], []]])
})

test('clues: no digits, no number words, no word of the topic, with a reason only for the giver', () => {
  const topic = { name: 'Döner-Zutat', low: 'unwichtig', high: 'völlig unverzichtbar' }
  for (const bad of ['', '7 Zwerge', 'halb 8', '½ Liter', '²', 'zwei Tassen', 'FÜNF Freunde', 'fuenf', 'bis zehn', 'Zutat', 'ein doner', 'DÖNER!', 'so unwichtig', 'Völlig egal'])
    assert.notEqual(objection(bad, topic), null, bad)
  for (const good of ['Zwiebeln', 'Einsteiger', 'einer', 'Dreieck', 'achtsam', 'Zehnagel', 'Neunauge', 'wichtig', 'elf Freunde', 'ein Bier und so'])
    assert.equal(objection(good, topic), null, good)
  assert.equal(objection('ein DÖNER', topic), '„DÖNER“ steht schon im Thema.')

  const t = round('0011')
  t.clue('  sieben   Zwerge ')
  assert.deepEqual([t.a.game.phase, t.a.game.problem, t.all[1].game.problem], ['clue', 'Zahlwörter von zwei bis zehn sind nicht erlaubt.', null])
  assert.ok(!JSON.stringify(t.all[1].got).includes('Zwerge'))
  for (const text of ['x'.repeat(41), 7, null, undefined, {}]) t.giver().act('clue', { text: [text] })
  t.giver().act('clue', { text: 'Xylophon' })
  t.all[1].act('clue', { text: [CLUE] })
  assert.equal(t.a.game.phase, 'clue')
  t.clue(`  ${'x'.repeat(20)}   ${'y'.repeat(19)} `)
  assert.equal(t.a.game.clue, `${'x'.repeat(20)} ${'y'.repeat(19)}`)
})

test('without a clue the turn is over after 60 seconds, with 0 points', () => {
  const t = round('0011')
  mock.timers.tick(60_000)
  assert.deepEqual([t.a.game.phase, t.a.game.skipped, t.scores()], ['skip', 'zeit', [0, 0]])
  t.a.act('next')
  assert.deepEqual([t.a.game.phase, t.a.game.team], ['clue', 1])
})

test('teams take turns and the clue giver rotates, also with unequal teams', () => {
  const t = round('00011')
  const givers: string[] = []
  const teams: number[] = []
  for (let n = 0; n < 8; n++) {
    givers.push(NAMES[t.all.indexOf(t.giver())]!)
    teams.push(t.a.game.team)
    t.turn(teams.at(-1) ? 1 : 0)
  }
  assert.deepEqual(teams, [0, 1, 0, 1, 0, 1, 0, 1])
  assert.deepEqual(givers, ['Anna', 'Dora', 'Ben', 'Emil', 'Cem', 'Dora', 'Anna', 'Emil'])
  assert.deepEqual([t.a.game.phase, t.scores()], ['over', [12, 4]])
})

test('a tie for first place is played off by those teams only, until it is decided', () => {
  const t = round('001122')
  for (let lap = 0; lap < 4; lap++) for (const off of [0, 0, 1]) t.turn(off)
  assert.deepEqual([t.a.game.phase, t.a.game.playoff, t.scores()], ['clue', true, [12, 12, 4]])
  assert.deepEqual([t.a.game.team, t.turn(1), t.a.game.team, t.turn(1)], [0, 1, 1, 1])
  assert.equal(t.a.game.phase, 'clue')
  assert.deepEqual([t.turn(2), t.turn(0)], [0, 3])
  assert.deepEqual([t.a.game.phase, t.scores()], ['over', [13, 16, 4]])
  t.all[1].act('again')
  assert.equal(t.a.game.phase, 'over')
  t.a.act('again')
  assert.deepEqual([t.a.game.phase, t.a.game.turns, t.a.game.setup!.lists.map((l) => l.length)], ['setup', 4, [2, 2, 2]])
  t.a.act('begin')
  assert.deepEqual([t.a.game.phase, t.a.game.playoff, t.scores(), t.a.game.teams[0]!.used], ['clue', false, [0, 0, 0], []])
})

test('a giver who leaves before the clue is replaced, with a new number and topic', () => {
  const t = round('00011')
  // The host is Anna and cannot leave, so it is the turn of Ben.
  t.turn(0)
  t.turn(0)
  assert.equal(t.giver(), t.all[1])
  const topic = t.a.game.topic!.name
  mock.timers.tick(40_000)
  t.host.drop(t.all[1])
  assert.equal(t.giver(), t.all[2])
  assert.notEqual(t.a.game.topic!.name, topic)
  assert.equal(t.a.game.timer!.left, 60_000)
  // After the clue the turn goes on without the giver, only the second chance is gone.
  t.clue()
  const [g] = t.guessers() as [Client]
  t.host.drop(t.all[2])
  g.act('joker', { id: 'zweite' })
  assert.deepEqual([g.game.phase, g.game.joker], ['guess', null])
  g.act('mark', { value: 5 })
  g.act('confirm')
  assert.equal(g.game.phase, 'reveal')
})

test('a team with fewer than two people online is skipped with 0 points', () => {
  const t = round('0011')
  t.host.drop(t.all[3])
  t.turn(0)
  assert.deepEqual([t.a.game.phase, t.a.game.skipped, t.a.game.team], ['skip', 'leer', 1])
  const back = new Client(t.host, 'Dora')
  t.a.act('next')
  t.turn(0)
  assert.deepEqual([t.a.game.phase, back.game.role], ['clue', 'guesser'])
  // The only guesser goes: nobody is left to guess.
  t.clue()
  t.host.drop(back)
  assert.deepEqual([t.a.game.phase, t.a.game.skipped, t.scores()], ['skip', 'leer', [6, 0]])
})

test('the game never hangs when almost everyone is offline', () => {
  const t = round('0011')
  for (const p of t.all.slice(1)) t.host.drop(p)
  for (let n = 0; t.a.game.phase !== 'over'; n++) {
    assert.ok(n < 20 || t.a.game.playoff)
    if (n >= 20) { t.a.act('end'); continue }
    t.a.act('next')
  }
  assert.deepEqual(t.scores(), [0, 0])
})

test('a kick that leaves one team ends the game with the scores so far', () => {
  const t = round('0011')
  t.turn(0)
  t.host.receive(t.a, { t: 'kick', id: t.all[3].id })
  assert.deepEqual([t.a.game.phase, t.a.game.skipped], ['skip', 'leer'])
  t.host.receive(t.a, { t: 'kick', id: t.all[2].id })
  assert.deepEqual([t.a.game.phase, t.scores()], ['over', [3, 0]])
  // With three teams the others play on.
  const three = round('001122')
  three.host.receive(three.a, { t: 'kick', id: three.all[2].id })
  three.host.receive(three.a, { t: 'kick', id: three.all[3].id })
  three.turn(0)
  assert.deepEqual([three.a.game.phase, three.a.game.team], ['clue', 2])
})

test('latecomers join a team during the setup, and only watch after the start', () => {
  const { a, all, host } = lobby(4)
  const early = new Client(host, 'Emil')
  a.act('split')
  early.act('team', { id: early.id, value: 1 })
  assert.deepEqual(a.game.setup!.free, [])
  assert.ok(a.game.setup!.lists[1]!.includes(early.id))
  a.act('begin')
  const late = new Client(host, 'Finn')
  assert.equal(late.game.role, 'watcher')
  assert.equal(a.game.teams.flatMap((x) => x.ids).length, all.length + 1)
  late.act('team', { id: late.id, value: 0 })
  late.act('mark', { value: 3 })
  assert.equal(late.game.role, 'watcher')
})

test('topics are remembered between evenings, and the oldest come back first', () => {
  let saved: string[] = topics.slice(0, -1).map((x) => x.id)
  const { a } = lobby(4, { load: () => saved, save: (ids) => { saved = ids } })
  a.act('split')
  a.act('begin')
  const played = () => topics.find((x) => x.name === a.game.topic!.name)!.id
  assert.equal(played(), topics.at(-1)!.id, 'the only new one')
  assert.equal(saved.at(-1), topics.at(-1)!.id)
  for (let n = 0; n < 3; n++) {
    mock.timers.tick(60_000)
    a.act('next')
    assert.equal(played(), topics[n]!.id)
  }
  assert.equal(new Set(saved).size, topics.length)
})

test('nonsense changes nothing in any phase', () => {
  const t = round('0011')
  const check = (phase: string) => {
    assert.equal(t.a.game.phase, phase)
    for (const p of t.all) for (const action of RUBBISH) {
      const before = t.a.got.length
      t.host.receive(p, { t: 'act', action })
      assert.equal(t.a.got.length, before, `${phase} ${JSON.stringify(action)?.slice(0, 80)}`)
    }
  }
  check('clue')
  t.clue()
  check('guess')
  mock.timers.tick(90_000)
  check('reveal')
  t.a.act('end')
  check('over')
  t.a.act('again')
  check('setup')
})

test('no view ever holds the number for guessers and watchers', () => {
  for (let seed = 0; seed < 60; seed++) {
    random = dice(seed)
    const n = 4 + (seed % 6)
    const { a, all, host } = lobby(n)
    const inner = (host as unknown as { game: { number: number } }).game
    a.act('teams', { value: Math.min(2 + (seed % 3), Math.floor(n / 2)) })
    a.act('split')
    a.act('turns', { value: 4 })
    a.act('begin')
    all.push(new Client(host, 'Zoe'))
    let steps = 0
    while (a.game.phase !== 'over' && steps++ < 1500) {
      for (const p of all) {
        const v = p.game
        if (v.phase !== 'clue' && v.phase !== 'guess') continue
        const secret = v.role === 'guesser' || v.role === 'watcher'
        assert.equal(v.number, secret ? null : inner.number)
        assert.deepEqual([v.points, v.role === 'giver' ? null : v.problem], [null, null])
        // Everyone else knows just as much, so no other field can give it away.
        if (secret) assert.deepEqual({ ...v, role: 0 }, { ...all.at(-1)!.game, role: 0 })
      }
      const roll = random()
      const p = all[Math.floor(random() * all.length)]!
      if (roll < 0.05) mock.timers.tick(30_000)
      else if (a.game.phase === 'reveal' || a.game.phase === 'skip') a.act('next')
      else if (roll < 0.3) p.act('clue', { text: [random() < 0.3 ? 'acht' : CLUE] })
      else if (roll < 0.55) p.act('mark', { value: 1 + Math.floor(random() * 10) })
      else if (roll < 0.6) p.act('joker', { id: JOKERS[Math.floor(random() * 3)] })
      else p.act('confirm')
    }
    assert.equal(a.game.phase, 'over', `seed ${seed}`)
  }
})
