import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { Wackelkandidat } from '../src/games/wackelkandidat/rules.ts'
import type { WackelkandidatView } from '../src/games/wackelkandidat/rules.ts'
import bank from '../src/games/wackelkandidat/questions.json' with { type: 'json' }
import { Host } from '../src/net/host.ts'
import { BaseClient } from './client.ts'

class Client extends BaseClient {
  get game() { return this.state.view.game as WackelkandidatView }
  of(p: Client) { return this.game.candidates.find((c) => c.id === p.id)! }
}

const NAMES = ['Anna', 'Ben', 'Cem', 'Dora', 'Emil', 'Finn', 'Gül', 'Hugo', 'Ina', 'Jan']

/** The last person directs, the first is the host and plays. */
function table(players: number, used: string[] = []) {
  const host = new Host('ABC234', { load: () => used, save() {} })
  const all = NAMES.slice(0, players + 1).map((n) => new Client(host, n)) as [Client, Client, Client, Client, ...Client[]]
  const director = all.pop()!
  host.receive(all[0]!, { t: 'game', id: 'wackelkandidat' })
  host.receive(all[0]!, { t: 'director', id: director.id })
  host.receive(all[0]!, { t: 'start' })
  const byId = (id: string | null) => all.find((c) => c.id === id)!
  /** Plays all questions of this round. `right` decides per answering player. */
  const round = (right: (c: Client, turn: number) => boolean) => {
    for (let n = 0; director.game.turnsLeft > 0; n++) {
      director.act('next')
      director.act(right(byId(director.game.activeId), n) ? 'right' : 'wrong')
    }
  }
  const toVote = () => {
    round(() => true)
    director.act('next')
    assert.equal(director.game.phase, 'vote')
  }
  return { host, all, director, byId, round, toVote }
}

test('three questions each, round the table, one of every level', () => {
  const { all, director, byId } = table(3)
  const order: string[] = []
  const levels: string[] = []
  while (director.game.turnsLeft > 0) {
    director.act('next')
    order.push(byId(director.game.activeId).id)
    levels.push(director.game.question!.level)
    director.act('next')
    assert.equal(director.game.question!.ruled, null, 'no next question before the ruling')
    director.act('right')
  }
  const seats = all.map((c) => c.id)
  assert.deepEqual(order, [...seats, ...seats, ...seats])
  for (const i of [0, 1, 2]) assert.deepEqual([levels[i], levels[i + 3], levels[i + 6]].sort(), ['easy', 'hard', 'medium'])
  assert.deepEqual(director.of(all[0]!).results, [true, true, true])
  director.act('right')
  assert.equal(director.of(all[2]!).results.length, 3, 'a second click does not count twice')
})

test('the timer counts down, pauses, restarts and never rules', () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const { all, director } = table(3)
    director.act('next')
    assert.deepEqual(all[0]!.game.timer, { total: 30_000, left: 30_000, running: true })
    mock.timers.tick(12_000)
    director.act('pause')
    mock.timers.tick(60_000)
    all[0]!.host.receive(all[0]!, { t: 'cam', on: true })
    assert.deepEqual(all[0]!.game.timer, { total: 30_000, left: 18_000, running: false })
    director.act('pause')
    mock.timers.tick(40_000)
    all[0]!.host.receive(all[0]!, { t: 'cam', on: false })
    assert.equal(all[0]!.game.timer!.left, 0)
    assert.equal(all[0]!.game.question!.ruled, null)
    director.act('restart')
    assert.equal(all[0]!.game.timer!.left, 30_000)
  } finally {
    mock.timers.reset()
  }
})

test('joker: the result counts for the receiver, the passer gets a new question', () => {
  const { all: [anna, ben, cem], director } = table(3)
  director.act('next')
  const { text, level } = director.game.question!
  ben.act('joker', { id: cem.id })
  anna.act('joker', { id: anna.id })
  anna.act('joker', { id: director.id })
  assert.equal(director.game.activeId, anna.id, 'only the active player, only to another living player')
  anna.act('joker', { id: cem.id })
  assert.equal(director.game.activeId, cem.id)
  assert.equal(director.game.question!.text, text)
  assert.equal(director.of(anna).joker, false)
  cem.act('joker', { id: ben.id })
  assert.equal(director.game.activeId, cem.id, 'a question is only handed on once')
  assert.equal(director.of(cem).joker, true)
  director.act('right')
  assert.deepEqual([director.of(cem).results, director.of(anna).results], [[true], []])
  director.act('next')
  assert.equal(director.game.activeId, anna.id)
  assert.notEqual(director.game.question!.text, text)
  assert.equal(director.game.question!.level, level)
  anna.act('joker', { id: ben.id })
  assert.equal(director.game.activeId, anna.id, 'once per game')
})

for (const players of [2, 3, 9]) {
  test(`levels are mixed, but fair, with ${players} players`, () => {
    const ids = Array.from({ length: players }, (_, i) => `p${i}`)
    const seats = { directorId: 'd', hostId: 'a', ids: ['d', ...ids], online: ['d', ...ids] }
    const cards = ['easy', 'medium', 'hard'].map((level) => ({ id: level, topic: '', level, question: level, answer: '', accepted: [] }))
    const orders = new Set<string>()
    for (let n = 0; n < 300; n++) {
      // Cards that never run out, so every question has the level of its turn.
      const game = new Wackelkandidat({ has: () => false, add() {}, order: () => [] }, seats, cards)
      // The second round shows that every round is dealt anew.
      const rounds = [1, 2].map((round) => {
        const passes = [0, 1, 2].map(() => ids.map((id) => {
          game.act('d', { a: 'next' }, seats)
          const v = game.view('d', seats)
          assert.deepEqual([v.round, v.activeId], [round, id])
          game.act('d', { a: id === 'p0' ? 'wrong' : 'right' }, seats)
          return v.question!.level
        }))
        for (const pass of passes) assert.ok(new Set(pass).size > 1, `everyone got ${pass[0]}`)
        for (const i of ids.keys()) {
          const own = passes.map((pass) => pass[i]!)
          assert.deepEqual(own.toSorted(), ['easy', 'hard', 'medium'])
          orders.add(`${i} ${own}`)
        }
        game.act('d', { a: 'next' }, seats)
        if (players > 2) {
          for (const id of ids) game.act(id, { a: 'vote', id: id === 'p0' ? 'p1' : 'p0' }, seats)
        }
        game.act('d', { a: 'next' }, seats)
        return String(passes)
      })
      if (rounds[0] !== rounds[1]) orders.add('new every round')
    }
    assert.equal(orders.size, players * 6 + 1, 'every player gets every order')
  })
}

test('wrong answers are listed for everyone, until undo or the next round', () => {
  const { all: [anna, ben, cem], director, round, toVote } = table(3)
  const ask = () => {
    director.act('next')
    return { text: director.game.question!.text, answer: director.game.secret!.answer }
  }
  const first = ask()
  assert.deepEqual(ben.of(anna).results, [])
  director.act('wrong')
  for (const c of [anna, ben, cem, director]) assert.deepEqual(c.of(anna).results, [first])
  director.act('undo')
  for (const c of [anna, ben, cem, director]) assert.deepEqual(c.of(anna).results, [])
  director.act('wrong')
  const second = ask()
  ben.act('joker', { id: anna.id })
  director.act('wrong')
  assert.deepEqual([cem.of(anna).results, cem.of(ben).results], [[first, second], []], 'listed for the one who answered')
  ask()
  director.act('right')
  assert.deepEqual(cem.of(ben).results, [true])
  round(() => false)
  const all = cem.of(anna).results
  assert.equal(all.length, 4)
  toVote()
  assert.deepEqual(cem.of(anna).results, all, 'still there in the vote')
  ben.act('vote', { id: anna.id })
  director.act('closeVote')
  assert.deepEqual(cem.of(anna).results, all, 'and in the result')
  director.act('next')
  assert.deepEqual(cem.game.candidates.map((c) => c.results), [[], [], []])
})

test('every sudden-death pair starts with an empty list', () => {
  const { all: [anna, ben], director, round } = table(2)
  round(() => false)
  assert.equal(anna.of(ben).results.length, 3)
  for (let pair = 0; pair < 2; pair++) {
    director.act('next')
    assert.equal(anna.game.sudden, true)
    assert.deepEqual([anna.of(anna).results, anna.of(ben).results], [[], []])
    round(() => false)
    assert.equal(anna.of(ben).results.length, 1)
  }
})

test('a wrong answer without a card is listed without an answer', () => {
  const { all: [anna, ben], director } = table(2, bank.questions.map((q) => q.id))
  director.act('next')
  director.act('wrong')
  assert.deepEqual(ben.of(anna).results, [{ text: 'Eigene Frage der Spielleitung', answer: null }])
})

test('undo takes back rulings, jokers and votes, but a shown answer stays shown', () => {
  const { all: [anna, , cem], director, toVote } = table(3)
  director.act('next')
  anna.act('joker', { id: cem.id })
  director.act('undo')
  assert.deepEqual([director.game.activeId, director.of(anna).joker], [anna.id, true])
  director.act('wrong')
  director.act('undo')
  assert.deepEqual(director.of(anna).results, [])
  assert.equal(director.game.question!.ruled, null)
  assert.ok(cem.game.question!.answer)
  assert.equal(cem.game.timer!.running, false)
  anna.act('joker', { id: cem.id })
  assert.equal(director.game.activeId, anna.id, 'no joker once the answer is out')
  director.act('right')
  assert.deepEqual(director.of(anna).results, [true])
  toVote()
  cem.act('vote', { id: anna.id })
  director.act('closeVote')
  assert.equal(director.of(anna).hearts, 2)
  director.act('undo')
  assert.equal(director.of(anna).hearts, 3)
  assert.equal(cem.game.myVote, anna.id)
})

test('the vote stays secret and the most votes lose a heart', () => {
  const { all, director, toVote } = table(4)
  const [anna, ben, cem, dora] = all
  toVote()
  for (const c of [...all, director]) c.got = c.got.slice(-1)
  anna.act('vote', { id: anna.id })
  director.act('vote', { id: anna.id })
  assert.equal(anna.got.length, 1, 'not for yourself, not by the director')
  anna.act('vote', { id: ben.id })
  anna.act('vote', { id: cem.id })
  ben.act('vote', { id: cem.id })
  cem.act('vote', { id: dora.id })
  assert.deepEqual(dora.game.candidates.map((c) => c.voted), [true, true, true, false])
  assert.deepEqual([anna.game.myVote, dora.game.myVote, director.game.myVote], [cem.id, null, null])
  for (const c of [dora, director]) {
    assert.ok(!c.got.some((m) => m.t === 'state' && (m.view.game as WackelkandidatView).candidates.some((x) => x.votes !== null)))
  }
  director.act('closeVote')
  assert.deepEqual(dora.game.candidates.map((c) => c.votes), [0, 0, 2, 1])
  assert.deepEqual(dora.game.heartLoss, { id: cem.id, hearts: 2 })
  assert.equal(dora.of(cem).hearts, 2)
  assert.equal(dora.game.myVote, null)
  director.act('next')
  assert.deepEqual([dora.game.round, dora.game.phase, dora.of(cem).results], [2, 'question', []])
})

test('votes end with the time, and the director can extend', () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const { all: [anna, ben, cem], director, toVote } = table(3)
    toVote()
    assert.equal(anna.game.timer!.left, 60_000)
    mock.timers.tick(60_000)
    anna.act('vote', { id: ben.id })
    assert.equal(director.of(anna).voted, false)
    assert.equal(director.game.phase, 'vote')
    director.act('extend')
    assert.equal(director.game.timer!.left, 30_000)
    cem.act('vote', { id: ben.id })
    assert.equal(director.of(cem).voted, true)
  } finally {
    mock.timers.reset()
  }
})

test('a tie brings one runoff, a second tie the decision of the director', () => {
  const { all, director, toVote } = table(4)
  const [anna, ben, cem, dora] = all
  toVote()
  anna.act('vote', { id: ben.id })
  ben.act('vote', { id: anna.id })
  director.act('closeVote')
  assert.deepEqual(director.game.tied, [anna.id, ben.id])
  director.act('next')
  director.act('decide', { id: anna.id })
  assert.deepEqual([director.game.phase, director.of(anna).hearts], ['reveal', 3])
  director.act('runoff')
  cem.act('vote', { id: dora.id })
  assert.equal(director.of(cem).voted, false, 'only the tied players can be voted for')
  cem.act('vote', { id: ben.id })
  dora.act('vote', { id: anna.id })
  director.act('closeVote')
  assert.equal(director.game.mustDecide, true)
  director.act('runoff')
  director.act('next')
  assert.equal(director.game.phase, 'reveal')
  cem.act('decide', { id: ben.id })
  director.act('decide', { id: cem.id })
  assert.equal(director.game.heartLoss, null)
  director.act('decide', { id: ben.id })
  assert.deepEqual([director.of(ben).hearts, director.of(cem).hearts], [2, 3])
  director.act('decide', { id: ben.id })
  assert.equal(director.of(ben).hearts, 2)
})

test('a runoff with a clear result costs that player a heart', () => {
  const { all: [anna, ben, cem], director, toVote } = table(3)
  toVote()
  director.act('closeVote')
  assert.equal(director.game.tied!.length, 3, 'nobody voted')
  director.act('runoff')
  anna.act('vote', { id: ben.id })
  cem.act('vote', { id: ben.id })
  director.act('closeVote')
  assert.equal(director.of(ben).hearts, 2)
})

test('two left: fewer right answers loses, equal means sudden death, last one wins', () => {
  const { all: [anna, ben], director, round } = table(2)
  round((c) => c === anna)
  director.act('next')
  assert.deepEqual([director.game.phase, director.of(ben).hearts], ['reveal', 2])
  director.act('next')
  round(() => true)
  director.act('next')
  assert.deepEqual([director.game.sudden, director.game.turnsLeft, director.of(ben).hearts], [true, 2, 2])
  director.act('next')
  anna.act('joker', { id: ben.id })
  assert.equal(director.game.activeId, anna.id, 'no joker in sudden death')
  director.act('wrong')
  round(() => false)
  director.act('next')
  assert.deepEqual([director.game.sudden, director.game.turnsLeft], [true, 2], 'both wrong: another pair')
  round((c) => c === ben)
  director.act('next')
  assert.deepEqual([director.of(anna).hearts, director.of(ben).hearts], [2, 2])
  for (let n = 0; n < 2; n++) {
    director.act('next')
    round((c) => c === ben)
    director.act('next')
  }
  assert.equal(director.of(anna).hearts, 0)
  director.act('next')
  assert.equal(anna.game.phase, 'over')
  assert.deepEqual(anna.game.candidates.filter((c) => c.hearts).map((c) => c.id), [ben.id])
})

test('at 0 hearts a player neither answers nor votes nor gets votes', () => {
  const { all, director, toVote } = table(4)
  const [anna, ben, cem] = all
  for (let n = 0; n < 3; n++) director.act('hearts', { id: ben.id, delta: -1 })
  assert.equal(director.of(ben).hearts, 0)
  assert.equal(director.game.turnsLeft, 9)
  toVote()
  ben.act('vote', { id: anna.id })
  anna.act('vote', { id: ben.id })
  assert.ok(director.game.candidates.every((c) => !c.voted))
  anna.act('vote', { id: cem.id })
  director.act('hearts', { id: cem.id, delta: 1 })
  assert.equal(director.of(cem).hearts, 3, 'never more than 3')
})

test('corrections: hearts, jokers, swap, and never without a last player', () => {
  const { all: [anna, ben], director } = table(2)
  director.act('jokers', { id: anna.id })
  assert.equal(director.of(anna).joker, false)
  director.act('next')
  const { text } = director.game.question!
  director.act('swap')
  assert.notEqual(director.game.question!.text, text)
  assert.equal(director.game.activeId, anna.id)
  for (let n = 0; n < 4; n++) director.act('hearts', { id: anna.id, delta: -1 })
  for (let n = 0; n < 4; n++) director.act('hearts', { id: ben.id, delta: -1 })
  assert.deepEqual([director.of(anna).hearts, director.of(ben).hearts], [0, 1])
  assert.equal(director.game.question, null, 'the question of a lost player goes away')
  director.act('next')
  assert.equal(director.game.phase, 'over')
  director.act('undo')
  assert.equal(director.game.phase, 'question')
})

test('nobody but the director may use the director tools', () => {
  const { all: [anna, ben], director } = table(3)
  director.act('next')
  const strip = (g: WackelkandidatView) => ({ ...g, timer: null })
  const before = strip(director.game)
  for (const c of [anna, ben]) {
    for (const a of ['next', 'right', 'wrong', 'swap', 'closeVote', 'runoff', 'pause', 'restart', 'extend', 'undo', 'end']) c.act(a)
    c.act('hearts', { id: ben.id, delta: -1 })
    c.act('jokers', { id: ben.id })
    c.act('decide', { id: ben.id })
  }
  for (const action of [null, 1, [], { a: 'hearts', id: anna.id, delta: 9 }, { a: 'hearts', id: 'x', delta: 1 }, { a: 'constructor' }]) {
    director.host.receive(director, { t: 'act', action })
  }
  assert.deepEqual(strip(director.game), before)
})

test('a dropped player keeps hearts and joker, a latecomer watches', () => {
  const { host, all: [anna, ben], director } = table(3)
  director.act('next')
  anna.act('joker', { id: ben.id })
  director.act('hearts', { id: ben.id, delta: -1 })
  host.drop(ben)
  const back = new Client(host, 'Ben')
  assert.equal(back.id, ben.id)
  assert.equal(back.of(back).hearts, 2)
  assert.equal(back.game.activeId, back.id)
  const late = new Client(host, 'Zoe')
  assert.equal(late.game.candidates.length, 3)
  late.act('vote', { id: anna.id })
})

test('without the director the clock stops, and a player who takes over leaves the table', () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const { host, all, director } = table(4)
    const [anna, ben] = all
    director.act('next')
    mock.timers.tick(10_000)
    host.drop(director)
    mock.timers.tick(90_000)
    host.receive(anna, { t: 'director', id: anna.id })
    assert.equal(anna.game.question, null, 'it was her question')
    assert.deepEqual(anna.game.candidates.map((c) => c.id), all.slice(1).map((c) => c.id))
    anna.act('next')
    assert.equal(anna.game.activeId, ben.id)
    assert.ok(anna.game.secret)
    mock.timers.tick(10_000)
    host.drop(anna)
    mock.timers.tick(90_000)
    assert.deepEqual(ben.game.timer, { total: 30_000, left: 20_000, running: false })
    const back = new Client(host, director.id && 'Emil')
    assert.equal(back.game.secret, null)
  } finally {
    mock.timers.reset()
  }
})

test('a whole game with 10 people: no leak, no repeat, and it ends even without cards', () => {
  // Only 400 questions are left, so the longest game has to run out of cards.
  const used = bank.questions.slice(0, -400).map((q) => q.id)
  const { all, director, byId } = table(9, used)
  const texts = new Set<string>()
  /** Wrong answers after their ruling. Only these are public, and one may equal the answer of an open question. */
  const ruledWrong = new Set<string>()
  let questions = 0
  let own = 0
  let leaksChecked = 0
  // Spreading the lost hearts evenly makes the longest possible game.
  while (director.game.phase !== 'over') {
    const g = director.game
    const alive = g.candidates.filter((c) => c.hearts > 0)
    if (g.phase === 'question' && (g.turnsLeft > 0 || g.question?.ruled === null)) {
      for (const c of all) c.got = []
      director.act('next')
      questions++
      const { text, topic } = director.game.question!
      const { answer } = director.game.secret!
      if (topic === 'Ohne Karte') own++
      else {
        assert.ok(!texts.has(text), `repeated: ${text}`)
        texts.add(text)
      }
      for (const c of all) {
        for (const m of c.got) {
          assert.ok(m.t === 'state')
          const v = m.view.game as WackelkandidatView
          assert.equal(v.secret, null)
          assert.equal(v.question!.answer, null)
          const { text: _, ...rest } = v.question!
          const candidates = v.candidates.map((c) => ({ ...c, results: c.results.filter((r) => r === true || !ruledWrong.has(JSON.stringify(r))) }))
          assert.ok(candidates.every((c) => c.results.every((r) => r === true)), 'only ruled questions are listed')
          if (answer.length > 3) assert.ok(!JSON.stringify([rest, candidates, m.view.players]).includes(answer), `${answer} leaked`)
          leaksChecked++
        }
      }
      const right = director.game.activeId === alive[0]!.id
      director.act(right ? 'right' : 'wrong')
      if (!right) ruledWrong.add(JSON.stringify(topic === 'Ohne Karte' ? { text: 'Eigene Frage der Spielleitung', answer: null } : { text, answer }))
      assert.equal(all[0]!.game.question!.answer, topic === 'Ohne Karte' ? null : answer)
    } else if (g.phase === 'vote') {
      const most = alive.toSorted((a, b) => b.hearts - a.hearts)
      for (const c of alive) byId(c.id).act('vote', { id: (c === most[0] ? most[1]! : most[0]!).id })
    } else director.act('next')
  }
  assert.equal(all[0]!.game.candidates.filter((c) => c.hearts).length, 1)
  assert.equal(texts.size, bank.questions.length - used.length)
  assert.equal(own, questions - texts.size)
  assert.ok(own > 0)
  assert.ok(leaksChecked >= questions * 9)
  console.log(`longest 10-person game: ${questions} questions in ${director.game.round} rounds, ${own} without a card`)
})

test('the last vote counts, and undo leads back to the vote without it', () => {
  const { host, all: [anna, ben, cem], director, toVote } = table(3)
  toVote()
  anna.act('vote', { id: ben.id })
  cem.act('vote', { id: anna.id })
  cem.act('vote', { id: ben.id })
  host.drop(ben)
  assert.equal(director.game.phase, 'vote', 'someone who dropped out still counts as missing')
  const back = new Client(host, 'Ben')
  back.act('vote', { id: anna.id })
  assert.deepEqual([director.game.phase, director.of(ben).hearts, director.of(ben).votes], ['reveal', 2, 2])
  director.act('undo')
  assert.deepEqual([director.game.phase, director.of(ben).hearts, director.game.timer!.running], ['vote', 3, false])
  assert.deepEqual(director.game.candidates.map((c) => c.voted), [true, false, true])
  back.act('vote', { id: cem.id })
  assert.equal(director.game.phase, 'reveal')
})

test('a runoff counts once every living player has voted, not only the tied ones', () => {
  const { all: [anna, ben, cem, dora], director, toVote } = table(4)
  toVote()
  anna.act('vote', { id: ben.id })
  ben.act('vote', { id: anna.id })
  director.act('closeVote')
  director.act('runoff')
  anna.act('vote', { id: ben.id })
  ben.act('vote', { id: anna.id })
  cem.act('vote', { id: ben.id })
  assert.equal(director.game.phase, 'vote')
  dora!.act('vote', { id: anna.id })
  assert.equal(director.game.mustDecide, true)
  director.act('undo')
  assert.deepEqual([director.game.phase, director.of(dora!).voted], ['vote', false])
  dora!.act('vote', { id: ben.id })
  assert.deepEqual([director.game.phase, director.of(ben).hearts], ['reveal', 2])
})

for (const how of ['kicked', 'director', 'out of hearts'] as const) {
  test(`the vote counts when the only missing voter is ${how}, and undo gets out of it`, () => {
    const t = table(4)
    const { host, all: [anna, ben, cem, dora], director } = t
    if (how === 'out of hearts') for (let n = 0; n < 2; n++) director.act('hearts', { id: dora!.id, delta: -1 })
    t.toVote()
    for (const c of [anna, cem]) c.act('vote', { id: ben.id })
    ben.act('vote', { id: anna.id })
    let lead = director
    if (how === 'kicked') kick(t, dora!)
    else if (how === 'director') {
      host.drop(director)
      host.receive(anna, { t: 'director', id: dora!.id })
      lead = dora!
    } else director.act('hearts', { id: dora!.id, delta: -1 })
    assert.deepEqual([anna.game.phase, anna.of(ben).hearts], ['reveal', 2])
    lead.act('undo')
    // Hearts can be given back, so that vote is open again. Someone who left cannot vote, so it goes back before the vote.
    assert.equal(anna.game.phase, how === 'out of hearts' ? 'vote' : 'question')
    assert.equal(anna.of(ben).hearts, 3)
  })
}

const kick = ({ host, all }: ReturnType<typeof table>, who: Client) => host.receive(all[0]!, { t: 'kick', id: who.id })

test('kicked while answering: the question goes, the round goes on, also after undo', () => {
  const t = table(4)
  const { all: [anna, ben, cem, dora], director } = t
  director.act('next')
  director.act('right')
  director.act('next')
  assert.equal(director.game.activeId, ben.id)
  director.act('wrong')
  const old = ben.id
  kick(t, ben)
  const gone = () => {
    assert.deepEqual(director.game.candidates.map((c) => c.id), [anna.id, cem.id, dora!.id])
    assert.deepEqual([director.game.question, director.game.timer, director.game.activeId], [null, null, cem.id])
  }
  gone()
  director.act('undo')
  gone()
  while (director.game.turnsLeft > 0) {
    director.act('next')
    assert.notEqual(director.game.activeId, old)
    director.act('right')
  }
  const back = new Client(t.host, 'Ben')
  assert.notEqual(back.id, old)
  assert.equal(director.game.candidates.length, 3, 'back as a spectator')
})

test('kicked during the vote: no vote from them or for them, also in a runoff and after undo', () => {
  const t = table(4)
  const { all: [anna, ben, cem, dora], director } = t
  t.toVote()
  anna.act('vote', { id: ben.id })
  ben.act('vote', { id: cem.id })
  cem.act('vote', { id: anna.id })
  kick(t, ben)
  assert.equal(anna.game.myVote, null)
  assert.deepEqual(director.game.candidates.map((c) => c.voted), [false, true, false])
  dora!.act('vote', { id: cem.id })
  director.act('closeVote')
  assert.deepEqual(director.game.tied, [anna.id, cem.id])
  kick(t, cem)
  assert.deepEqual(director.game.tied, [anna.id])
  director.act('undo')
  assert.deepEqual([director.game.phase, director.game.candidates.length, director.game.candidates.some((c) => c.voted)], ['vote', 2, false])
  director.act('closeVote')
  assert.equal(director.game.phase, 'reveal')
})

test('kicked after a joker: the question stays, their own turn goes', () => {
  const t = table(3)
  const { all: [, ben, cem], director } = t
  director.act('next')
  director.act('right')
  director.act('next')
  const { text } = director.game.question!
  ben.act('joker', { id: cem.id })
  const left = director.game.turnsLeft
  kick(t, ben)
  assert.deepEqual([director.game.question!.text, director.game.activeId], [text, cem.id])
  assert.ok(director.game.turnsLeft < left)
  cem.act('joker', { id: t.all[0]!.id })
  assert.equal(director.game.activeId, cem.id, 'still handed on only once')
})

test('kicked down to one: the game ends with a winner', () => {
  const t = table(3)
  kick(t, t.all[1]!)
  kick(t, t.all[2]!)
  t.director.act('next')
  assert.deepEqual([t.director.game.phase, t.director.game.candidates.length], ['over', 1])
})

test('director kicked: the clock stops until the host appoints another', () => {
  const t = table(4)
  const { host, all: [anna, ben, cem], director } = t
  director.act('next')
  kick(t, director)
  assert.deepEqual([anna.state.view.paused, anna.game.directorId, anna.game.secret, anna.game.timer!.running], [true, null, null, false])
  anna.act('joker', { id: ben.id })
  assert.equal(anna.game.activeId, anna.id)
  host.receive(anna, { t: 'director', id: cem.id })
  assert.equal(anna.state.view.paused, false)
  assert.ok(cem.game.secret)
  cem.act('pause')
  cem.act('right')
  assert.deepEqual(cem.of(anna).results, [true])
})
