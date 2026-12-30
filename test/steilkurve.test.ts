import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Seats } from '../src/games/game.ts'
import { JOKERS, QUESTIONS, Steilkurve, worth } from '../src/games/steilkurve/rules.ts'
import type { Joker, SteilkurveView } from '../src/games/steilkurve/rules.ts'
import bank from '../src/games/steilkurve/questions.json' with { type: 'json' }
import { Host } from '../src/net/host.ts'
import { BaseClient, dice, NAMES, RUBBISH } from './client.ts'

class Client extends BaseClient {
  get game() { return this.state.view.game as SteilkurveView }
  of(p: Client) { return this.game.players.find((x) => x.id === p.id)! }
}

const levelOf = (text: string) => bank.questions.find((q) => q.question === text)!.level

/** The first person is the host and plays, the last one directs. `teams` gives the team of each player. */
function table(players: number, teams?: number[], used: string[] = []) {
  const host = new Host('ABC234', { load: () => used, save() {} })
  const all = NAMES.slice(0, players + 1).map((n) => new Client(host, n))
  const director = all.pop()!
  const [anna, ben, cem, dora] = all as [Client, Client, Client, Client]
  host.receive(anna, { t: 'game', id: 'steilkurve' })
  host.receive(anna, { t: 'director', id: director.id })
  host.receive(anna, { t: 'start' })
  if (teams) {
    director.act('mode', { id: 'teams' })
    director.act('teams', { value: Math.max(...teams) + 1 })
    all.forEach((c, i) => c.act('team', { id: c.id, value: teams[i] }))
  }
  const right = () => director.game.right!
  const wrong = () => (right() + 1) % 4
  const reveal = () => {
    director.act('reveal')
    if (director.game.phase === 'question') director.act('reveal')
    assert.equal(director.game.phase, 'reveal')
  }
  const scores = () => all.map((c) => director.of(c)?.score)
  /** Skips ahead without anyone answering. */
  const goTo = (n: number) => {
    while (director.game.number < n) {
      reveal()
      director.act('next')
    }
  }
  return { host, all, director, anna, ben, cem, dora, right, wrong, reveal, scores, goTo, back: (name: string) => new Client(host, name) }
}

/** Nothing may happen, so nobody gets a new state. */
function ignored(all: Client[], run: () => void) {
  const before = all.map((c) => c.got.length)
  run()
  assert.deepEqual(all.map((c) => c.got.length), before)
}

test('all 30 questions are worth 1, 1, 2, 2 up to 15, 15, come from that level and never repeat', () => {
  const values = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15]
  assert.equal(values.length, QUESTIONS)
  const { all: [anna, ben], director, right, wrong, reveal } = table(2)
  director.act('begin')
  const seen = new Set<string>()
  let sum = 0
  for (const [i, value] of values.entries()) {
    assert.deepEqual([anna!.game.number, anna!.game.value, worth(i + 1)], [i + 1, value, value])
    const { text, answers } = anna!.game.question!
    const q = bank.questions.find((x) => x.question === text)!
    assert.equal(q.level, value)
    assert.deepEqual([...answers].sort(), [q.answer, ...q.wrong].sort())
    assert.equal(answers[right()], q.answer)
    seen.add(text)
    anna!.act('answer', { value: right() })
    ben!.act('answer', { value: wrong() })
    reveal()
    sum += value
    assert.deepEqual([anna!.of(anna!).delta, anna!.of(ben!).delta, anna!.of(anna!).score, anna!.of(ben!).score], [value, 0, sum, 0])
    director.act('next')
  }
  assert.equal(seen.size, QUESTIONS)
  assert.equal(sum, 240)
  assert.equal(anna!.game.phase, 'over')
  assert.equal(anna!.game.question, null)
})

test('the right answer moves around', () => {
  const places = new Set<number>()
  for (let i = 0; i < 60; i++) {
    const { director, right } = table(2)
    director.act('begin')
    places.add(right())
  }
  assert.equal(places.size, 4)
})

for (const [joker, right, wrong, none] of [['halb', 2, 0, 0], ['spion', 2, 0, 0], ['risiko', 4, -2, -2]] as [Joker, number, number, number][]) {
  test(`${joker}: ${right} when right, ${wrong} when wrong, ${none} without an answer`, () => {
    for (const [how, points] of [['right', right], ['wrong', wrong], ['none', none]] as const) {
      const t = table(3)
      t.director.act('begin')
      t.goTo(3)
      t.anna.act('joker', { id: joker })
      assert.deepEqual(t.ben.of(t.anna).used, [joker])
      const n = how === 'right' ? t.right() : [0, 1, 2, 3].find((i) => i !== t.right() && !t.anna.game.removed.includes(i))!
      if (how !== 'none') t.anna.act('answer', { value: n })
      t.ben.act('answer', { value: t.right() })
      t.reveal()
      assert.deepEqual([t.ben.of(t.anna).delta, t.ben.of(t.anna).score, t.ben.of(t.ben).delta], [points, points, 2])
    }
  })
}

test('50/50 removes two wrong answers, only for the one who used it, and they cannot be picked', () => {
  const { all, director, anna, ben, right } = table(3)
  director.act('begin')
  anna.act('joker', { id: 'halb' })
  const { removed } = anna.game
  assert.equal(new Set(removed).size, 2)
  assert.ok(!removed.includes(right()))
  for (const c of [ben, all[2]!, director]) assert.deepEqual(c.game.removed, [])
  ignored([...all, director], () => anna.act('answer', { value: removed[0] }))
  ben.act('answer', { value: removed[0] })
  assert.equal(director.of(ben).pick, removed[0])
})

test('the spy sees earlier and later picks at once, everyone else only that they answered', () => {
  const { all, director, anna, ben, cem } = table(3)
  director.act('begin')
  ben.act('answer', { value: 2 })
  assert.deepEqual([anna.of(ben).locked, anna.of(ben).pick], [true, null])
  anna.act('joker', { id: 'spion' })
  assert.equal(anna.of(ben).pick, 2)
  cem.act('answer', { value: 1 })
  assert.equal(anna.of(cem).pick, 1)
  assert.deepEqual([ben.of(cem).pick, cem.of(ben).pick, ben.of(ben).pick], [null, null, 2])
  assert.equal(anna.game.right, null, 'the spy does not learn the right answer')
  assert.deepEqual(all.map((c) => c.game.asked), [false, false, false])
})

test('one joker per question for all together, the first one counts', () => {
  const { all, director, anna, ben, reveal } = table(3)
  director.act('begin')
  anna.act('joker', { id: 'risiko' })
  ignored([...all, director], () => {
    ben.act('joker', { id: 'halb' })
    anna.act('joker', { id: 'spion' })
  })
  assert.deepEqual([ben.of(ben).used, anna.of(anna).used, ben.game.joker], [[], ['risiko'], { id: anna.id, kind: 'risiko', n: 1 }])
  reveal()
  ignored([...all, director], () => ben.act('joker', { id: 'halb' }))
  director.act('next')
  assert.equal(ben.game.joker, null)
  ignored([...all, director], () => anna.act('joker', { id: 'risiko' }))
  ben.act('joker', { id: 'risiko' })
  assert.equal(ben.game.joker!.n, 2)
})

test('no joker after the own answer, and an answer stays', () => {
  const { all, director, anna, ben } = table(2)
  director.act('begin')
  anna.act('answer', { value: 0 })
  ignored([...all, director], () => {
    for (const id of JOKERS) anna.act('joker', { id })
    anna.act('answer', { value: 1 })
  })
  ben.act('joker', { id: 'halb' })
  assert.deepEqual(ben.of(ben).used, ['halb'])
})

test('revealing early asks the director once, offline players never hold it up', () => {
  const { host, all, director, anna, ben, cem, right } = table(3)
  director.act('begin')
  anna.act('answer', { value: right() })
  ignored(all, () => director.act('reveal'))
  assert.deepEqual([director.game.phase, director.game.asked], ['question', true])
  ben.act('answer', { value: right() })
  host.drop(cem)
  director.act('reveal')
  assert.deepEqual([director.game.phase, anna.of(cem).delta, anna.of(cem).locked], ['reveal', 0, false])
  director.act('next')
  assert.equal(director.game.asked, false)
  anna.act('answer', { value: 0 })
  ben.act('answer', { value: 0 })
  director.act('reveal')
  assert.equal(director.game.phase, 'reveal', 'only the offline player is missing')
})

test('swapping brings another question of the level, clears the picks and gives the joker back', () => {
  const { all, director, anna, ben, reveal } = table(2)
  director.act('begin')
  const first = anna.game.question!.text
  anna.act('joker', { id: 'halb' })
  ben.act('answer', { value: 0 })
  director.act('swap')
  const { question, number, joker, removed } = anna.game
  assert.notEqual(question!.text, first)
  assert.deepEqual([levelOf(question!.text), number, joker, removed], [1, 1, null, []])
  assert.deepEqual([anna.of(anna).used, anna.of(ben).locked, director.of(ben).pick], [[], false, null])
  anna.act('joker', { id: 'halb' })
  assert.equal(anna.game.removed.length, 2)
  reveal()
  ignored([...all, director], () => director.act('swap'))
})

test('released, a player answers again, and keeps the joker used before', () => {
  const { all, director, anna, ben, right, wrong, reveal } = table(2)
  director.act('begin')
  anna.act('joker', { id: 'risiko' })
  anna.act('answer', { value: wrong() })
  ignored([...all, director], () => {
    anna.act('release', { id: anna.id })
    director.act('release', { id: ben.id })
  })
  director.act('release', { id: anna.id })
  assert.deepEqual([ben.of(anna).locked, anna.of(anna).pick], [false, null])
  anna.act('answer', { value: right() })
  reveal()
  assert.equal(anna.of(anna).score, 2)
  ignored([...all, director], () => director.act('release', { id: anna.id }))
})

test('the score is corrected in steps of the value, below zero too', () => {
  const { all, director, anna, ben, goTo, reveal } = table(2)
  director.act('begin')
  goTo(5)
  director.act('score', { id: anna.id, delta: -1 })
  reveal()
  director.act('score', { id: ben.id, delta: 1 })
  assert.deepEqual([ben.of(anna).score, ben.of(ben).score], [-3, 3])
  ignored([...all, director], () => {
    for (const delta of [0, 2, -5, '1', NaN]) director.act('score', { id: ben.id, delta })
    director.act('score', { id: director.id, delta: 1 })
    ben.act('score', { id: ben.id, delta: 1 })
  })
})

test('teams add up, unequal teams count the average with one decimal', () => {
  const even = table(4, [0, 1, 0, 1])
  even.director.act('begin')
  for (const c of even.all) c.act('answer', { value: c === even.dora ? even.wrong() : even.right() })
  even.reveal()
  assert.deepEqual([even.anna.game.teams, even.anna.game.average], [[2, 1], false])

  const { host, director, anna, ben, cem, dora, right, reveal } = table(4, [0, 0, 0, 1])
  director.act('begin')
  for (const c of [anna, ben, dora]) c.act('answer', { value: right() })
  reveal()
  assert.deepEqual([anna.game.teams, anna.game.average], [[0.7, 1], true])
  // Gone from the table, but the points and the size of the team stay.
  host.receive(anna, { t: 'kick', id: ben.id })
  assert.deepEqual([anna.game.teams, anna.game.average, anna.of(ben)], [[0.7, 1], true, undefined])
  host.receive(anna, { t: 'kick', id: cem.id })
  assert.deepEqual([anna.game.teams, anna.game.average], [[0.7, 1], true])
})

test('teams that started equal keep the sum when someone leaves', () => {
  const { host, director, anna, cem, right, reveal } = table(4, [0, 0, 1, 1])
  director.act('begin')
  cem.act('answer', { value: right() })
  reveal()
  host.receive(anna, { t: 'kick', id: cem.id })
  assert.deepEqual([anna.game.teams, anna.game.average], [[0, 1], false])
})

test('the director sets up, everyone picks a team, every team needs one person', () => {
  const { host, all, director, anna, ben, cem } = table(3)
  assert.equal(anna.game.fits, true)
  ignored([...all, director], () => {
    anna.act('mode', { id: 'teams' })
    anna.act('begin')
    director.act('mode', { id: 'alle' })
    director.act('mode', { id: 'sonst' })
  })
  director.act('mode', { id: 'teams' })
  assert.deepEqual([anna.game.setup!.free, anna.game.fits], [all.map((c) => c.id), false], 'the director is not to be shared out')
  ignored([...all, director], () => {
    anna.act('teams', { value: 3 })
    anna.act('split')
    anna.act('team', { id: ben.id, value: 0 })
    director.act('team', { id: director.id, value: 0 })
    director.act('begin')
  })
  anna.act('team', { id: anna.id, value: 0 })
  director.act('team', { id: ben.id, value: 0 })
  cem.act('team', { id: cem.id, value: 0 })
  assert.equal(anna.game.fits, false, 'an empty team')
  director.act('split')
  assert.deepEqual([anna.game.fits, anna.game.setup!.lists.flat().length], [true, 3])
  director.act('teams', { value: 4 })
  assert.equal(anna.game.fits, false)
  director.act('mode', { id: 'alle' })
  host.drop(cem)
  assert.equal(anna.game.fits, true)
  host.drop(ben)
  assert.equal(anna.game.fits, false, 'one player alone is no game')
})

test('dropped out and back again: score, jokers and answer are still there', () => {
  const { host, director, anna, ben, right, reveal, back } = table(3)
  director.act('begin')
  ben.act('joker', { id: 'risiko' })
  ben.act('answer', { value: right() })
  reveal()
  director.act('next')
  ben.act('joker', { id: 'halb' })
  const { removed } = ben.game
  ben.act('answer', { value: right() })
  host.drop(ben)
  assert.equal(anna.of(ben).locked, true)
  const again = back('Ben')
  assert.equal(again.id, ben.id)
  assert.deepEqual(again.game.removed, removed)
  assert.deepEqual(again.of(again), { id: ben.id, team: null, score: 2, used: ['risiko', 'halb'], locked: true, pick: right(), delta: null })
})

test('latecomers watch until the next game', () => {
  const { all, director, reveal, back } = table(2)
  director.act('begin')
  const late = back('Zoe')
  assert.equal(late.of(late), undefined)
  assert.ok(late.game.question)
  ignored([...all, director, late], () => {
    late.act('answer', { value: 0 })
    late.act('joker', { id: 'spion' })
  })
  reveal()
  director.act('end')
  director.act('again')
  director.act('begin')
  assert.equal(late.of(late).score, 0)
})

test('kicked, a player leaves the game and does not hold it up', () => {
  const { host, director, anna, ben, cem } = table(3)
  director.act('begin')
  cem.act('joker', { id: 'spion' })
  host.receive(anna, { t: 'kick', id: cem.id })
  assert.deepEqual(anna.game.players.map((p) => p.id), [anna.id, ben.id])
  for (const c of [anna, ben]) c.act('answer', { value: 0 })
  director.act('reveal')
  assert.equal(anna.game.phase, 'reveal')
})

test('without a director the game waits, the new one leaves the players, the old one watches', () => {
  const { host, director, anna, ben, cem, right, back } = table(3)
  director.act('begin')
  anna.act('answer', { value: right() })
  host.drop(director)
  assert.equal(anna.state.view.paused, true)
  ignored([anna, ben, cem], () => ben.act('answer', { value: 0 }))
  host.receive(anna, { t: 'director', id: cem.id })
  assert.equal(anna.state.view.paused, false)
  assert.equal(anna.of(cem), undefined)
  assert.equal(typeof cem.game.right, 'number')
  const old = back(NAMES[3]!)
  assert.deepEqual([old.game.right, old.of(old), old.of(anna).pick], [null, undefined, null])
  ignored([anna, ben, cem, old], () => old.act('reveal'))
  ben.act('answer', { value: 0 })
  cem.act('reveal')
  assert.equal(anna.game.phase, 'reveal')
})

test('another round keeps the mode and the teams', () => {
  const { all, director, anna, right, reveal } = table(4, [0, 1, 1, 0])
  director.act('begin')
  anna.act('joker', { id: 'risiko' })
  anna.act('answer', { value: right() })
  reveal()
  director.act('end')
  assert.deepEqual([anna.game.phase, anna.of(anna).score, anna.game.teams], ['over', 2, [2, 0]])
  ignored([...all, director], () => anna.act('again'))
  director.act('again')
  assert.deepEqual([anna.game.phase, anna.game.mode, anna.game.fits, anna.game.players], ['setup', 'teams', true, []])
  assert.deepEqual(anna.game.setup!.lists, [[all[0]!.id, all[3]!.id], [all[1]!.id, all[2]!.id]])
  director.act('begin')
  assert.deepEqual([anna.of(anna).score, anna.of(anna).used], [0, []])
})

test('a used up level brings back the question asked longest ago', () => {
  const level = bank.questions.filter((q) => q.level === 1)
  const { director } = table(2, undefined, [...level.slice(1), level[0]!].map((q) => q.id))
  director.act('begin')
  assert.equal(director.game.question!.text, level[1]!.question)
  director.act('swap')
  assert.equal(director.game.question!.text, level[2]!.question)
  const fresh = table(2, undefined, level.slice(1).map((q) => q.id))
  fresh.director.act('begin')
  assert.equal(fresh.director.game.question!.text, level[0]!.question)
})

test('rubbish and forbidden actions change nothing', () => {
  const { all, director, anna, reveal } = table(3, [0, 1, 1])
  const both = [...all, director]
  const nothing = (actions: [Client, string, object?][]) => ignored(both, () => {
    for (const c of both) for (const action of RUBBISH) c.host.receive(c, { t: 'act', action })
    for (const c of both) for (const a of ['answer', 'reveal2', 'release', 'score']) for (const value of [undefined, null, NaN, -1, 4, 1.5, '1', [], {}]) c.act(a, { value, id: value, delta: value })
    for (const [c, a, rest] of actions) c.act(a, rest)
  })
  nothing([[anna, 'answer', { value: 1 }], [director, 'reveal'], [director, 'next'], [director, 'swap'], [director, 'end'], [director, 'again'], [anna, 'joker', { id: 'halb' }]])
  director.act('begin')
  const players: [Client, string, object?][] = ['reveal', 'next', 'swap', 'end', 'again', 'begin'].map((a) => [anna, a])
  nothing([...players, [director, 'next'], [director, 'again'], [director, 'begin'], [director, 'answer', { value: 1 }], [director, 'joker', { id: 'halb' }], [director, 'mode', { id: 'alle' }], [anna, 'team', { id: anna.id, value: 1 }]])
  reveal()
  nothing([...players, [director, 'reveal'], [director, 'swap'], [anna, 'answer', { value: 1 }], [anna, 'joker', { id: 'halb' }]])
  director.act('end')
  nothing([...players, [director, 'end'], [director, 'score', { id: anna.id, delta: 1 }], [director, 'next']])
})

test('leaks: whatever stays hidden can be anything without changing what a player sees', (t) => {
  const roll = dice(20261230)
  t.mock.method(Math, 'random', roll)
  const pick = <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!
  const played = new Set<Joker>()
  let checks = 0

  for (let game = 0; game < 60; game++) {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, 3 + (game % 4))
    const seats: Seats = { directorId: 'a', hostId: 'b', ids, online: ids }
    const used = new Set<string>()
    const rules = new Steilkurve({ has: (id) => used.has(id), add: (id) => void (used.delete(id), used.add(id)), order: () => [...used] })
    // The private state, to change what is hidden.
    const inside = rules as unknown as { question: { right: number }; removed: number[]; players: { id: string; pick: number | null }[] }

    const check = () => {
      const { phase, joker, right } = rules.view('a', seats)
      if (phase !== 'question') return
      const { question, players } = inside
      const before = { removed: inside.removed, picks: players.map((p) => p.pick) }
      for (const id of [...ids.slice(1), 'watcher']) {
        const seen = rules.view(id, seats)
        assert.deepEqual([seen.right, seen.asked], [null, false])
        const spy = joker?.id === id && joker.kind === 'spion'
        const halved = joker?.id === id && joker.kind === 'halb'
        for (const p of seen.players) if (p.id !== id && !spy) assert.equal(p.pick, null)
        if (!halved) assert.deepEqual(seen.removed, [])
        else assert.ok(seen.removed.length === 2 && !seen.removed.includes(right!))
        for (let n = 1; n < 4; n++) {
          question.right = (right! + n) % 4
          if (!halved && joker?.kind === 'halb') inside.removed = [n]
          players.forEach((p, i) => { if (p.id !== id && !spy && p.pick !== null) p.pick = (before.picks[i]! + n) % 4 })
          assert.deepEqual(rules.view(id, seats), seen)
        }
        question.right = right!
        inside.removed = before.removed
        players.forEach((p, i) => { p.pick = before.picks[i]! })
        checks++
      }
    }

    if (game % 2) {
      rules.act('a', { a: 'mode', id: 'teams' }, seats)
      rules.act('a', { a: 'split' }, seats)
    }
    rules.act('a', { a: 'begin' }, seats)
    while (rules.view('a', seats).phase !== 'over') {
      const id = pick(ids)
      const action = id !== 'a'
        ? pick([{ a: 'answer', value: pick([0, 1, 2, 3]) }, { a: 'joker', id: pick(JOKERS) }])
        : pick([{ a: 'reveal' }, { a: 'reveal' }, { a: 'next' }, { a: 'next' }, { a: 'swap' }, { a: 'release', id: pick(ids) }, { a: 'score', id: pick(ids), delta: 1 }])
      const kind = rules.act(id, action, seats)
      if (kind && action.a === 'joker') played.add((action as { id: Joker }).id)
      check()
    }
  }
  assert.deepEqual([...played].sort(), [...JOKERS].sort())
  assert.ok(checks > 10_000, `${checks} checks`)
})
