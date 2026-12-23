import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import bank from '../src/games/punktewand/questions.json' with { type: 'json' }
import topicBank from '../src/games/punktewand/topics.json' with { type: 'json' }
import { columns } from '../src/games/punktewand/rules.ts'
import type { PunktewandView } from '../src/games/punktewand/rules.ts'
import { Host } from '../src/net/host.ts'
import { BaseClient } from './client.ts'

class Client extends BaseClient {
  get game() { return this.state.view.game as PunktewandView }
  get q() { return this.game.question! }
  /** The ids in the filled places. */
  get picked() { return this.game.setup!.places.flatMap((p) => p?.id ?? []) }
  by(id: string) { return this.game.setup!.places.find((p) => p?.id === id)?.by }
  score(of: Client) { return this.game.scores.find((s) => s.id === of.id)?.score }
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }))
afterEach(() => mock.timers.reset())

/** Anna is the host and plays, Dora directs. */
function table(stored: string[] = []) {
  let saved = stored
  const host = new Host('ABC234', { load: () => stored, save: (ids) => { saved = ids } })
  const [anna, ben, cem, dora] = ['Anna', 'Ben', 'Cem', 'Dora'].map((n) => new Client(host, n)) as [Client, Client, Client, Client]
  host.receive(anna, { t: 'game', id: 'punktewand' })
  host.receive(anna, { t: 'director', id: dora.id })
  host.receive(anna, { t: 'start' })
  return { host, anna, ben, cem, dora, saved: () => saved }
}
function playing() {
  const t = table()
  t.dora.act('shuffle')
  t.dora.act('begin')
  return t
}
const up = ({ anna, ben, cem, dora }: ReturnType<typeof table>) => [anna, ben, cem, dora].find((c) => c.id === dora.game.turnId)!
/** A question waits for the turn player. `one` and `two` are the others. The host is never `one`. */
function asked(value = 300) {
  const t = playing()
  t.dora.act('open', { category: 0, value })
  const turn = up(t)
  const [one, two] = [t.ben, t.cem, t.anna].filter((c) => c !== turn) as [Client, Client]
  return { ...t, turn, one, two }
}
/** The turn player was wrong, so the buzzers are open. */
function open(value = 300) {
  const t = asked(value)
  t.dora.act('wrong')
  return t
}

/** What the open buzzers and the answer after them look like to one player. */
const wait = (c: Client) => [c.game.phase, c.game.question?.buzzers, !!c.game.question?.answer, c.game.timer?.left ?? null]
const OPEN = ['question', 'open', false, 5_000]
const SHOWN = ['question', 'closed', true, null]

test('nobody buzzes: after 5 seconds the answer shows for 4 seconds, then the next one is up', () => {
  const { turn, one, two, dora } = open()
  for (const c of [turn, one, two, dora]) assert.deepEqual(wait(c), OPEN)
  const { answer } = dora.game.secret!
  mock.timers.tick(4_999)
  assert.deepEqual([one.q.buzzers, one.q.answer, one.game.secret], ['open', null, null])
  mock.timers.tick(1)
  for (const c of [turn, one, two, dora]) {
    assert.deepEqual(wait(c), SHOWN)
    assert.deepEqual([c.q.answer, c.q.timeUp], [answer, true])
  }
  one.act('buzz')
  assert.equal(dora.q.buzzed, null, 'too late')
  mock.timers.tick(3_999)
  assert.equal(one.game.phase, 'question')
  mock.timers.tick(1)
  assert.equal(one.game.phase, 'board')
  assert.notEqual(one.game.turnId, turn.id)
  assert.deepEqual([dora.score(turn), dora.score(one), dora.score(two)], [-300, 0, 0])
  mock.timers.tick(60_000)
  assert.equal(one.game.phase, 'board')
})

test('the director goes on before the 4 seconds are over, and the next question keeps its own time', () => {
  const { one, dora } = open()
  mock.timers.tick(6_000)
  dora.act('close')
  assert.equal(one.game.phase, 'board')
  dora.act('open', { category: 1, value: 100 })
  mock.timers.tick(60_000)
  assert.deepEqual(wait(one), ['question', 'closed', false, null], 'no time limit for the turn player')
  dora.act('wrong')
  assert.deepEqual(wait(one), OPEN)
})

test('a buzz in the last moment stops the clock, and a wrong one starts it again', () => {
  const { one, two, dora } = open()
  mock.timers.tick(4_999)
  one.act('buzz')
  mock.timers.tick(60_000)
  assert.deepEqual([dora.q.buzzed, ...wait(two)], [one.id, 'question', 'open', false, null])
  dora.act('wrong')
  assert.deepEqual(wait(two), OPEN)
  mock.timers.tick(4_999)
  assert.equal(two.q.answer, null)
  two.act('buzz')
  dora.act('right')
  mock.timers.tick(60_000)
  assert.deepEqual([two.game.phase, two.q.solvedBy, two.q.answer], ['question', two.id, null], 'a solved one waits for the director')
})

test('undo stops the clock, or gives open buzzers their full time again', () => {
  const { host, anna, turn, one, two, dora } = open()
  mock.timers.tick(3_000)
  dora.act('undo')
  mock.timers.tick(60_000)
  assert.deepEqual([dora.q.buzzed, ...wait(one)], [turn.id, 'question', 'closed', false, null])
  dora.act('wrong')
  assert.deepEqual(wait(one), OPEN)
  // Points of an earlier question go back while the buzzers of the next one are open.
  dora.act('skip')
  dora.act('open', { category: 1, value: 100 })
  const up2 = [turn, one, two].find((c) => c.id === dora.game.turnId)!
  // The host's own link never drops, but the rules must not care who it is.
  host.drop(up2)
  dora.act('buzzers')
  assert.deepEqual(wait(dora), OPEN, 'opened by the director')
  mock.timers.tick(3_000)
  dora.act('undo')
  assert.deepEqual([dora.score(turn), ...wait(dora)], [0, ...OPEN])
  mock.timers.tick(5_000)
  assert.deepEqual(wait(dora), SHOWN)
  assert.ok(anna.state)
})

test('undo for someone who is gone leaves the buzzers open with a fresh clock', () => {
  let t = open()
  while (t.one === t.anna) t = open()
  const { host, anna, one, two, dora } = t
  one.act('buzz')
  dora.act('wrong')
  host.receive(anna, { t: 'kick', id: one.id })
  mock.timers.tick(3_000)
  dora.act('undo')
  assert.deepEqual([dora.q.buzzed, ...wait(two)], [null, ...OPEN])
})

test('everyone is locked out: the clock runs down, and the director can still undo', () => {
  const { one, two, dora } = open()
  for (const c of [one, two]) {
    c.act('buzz')
    dora.act('wrong')
  }
  assert.equal(dora.q.lockedOut.length, 3)
  assert.deepEqual(wait(dora), OPEN)
  mock.timers.tick(4_000)
  dora.act('undo')
  assert.deepEqual([dora.q.buzzed, dora.game.timer], [two.id, null])
  dora.act('wrong')
  mock.timers.tick(5_000)
  assert.deepEqual(wait(one), SHOWN)
  mock.timers.tick(4_000)
  assert.equal(one.game.phase, 'board')
})

test('the director is lost: nothing moves on, and the interrupted wait starts over', () => {
  for (const back of ['same', 'other'] as const) for (const before of [3_000, 8_000]) {
    let t = open()
    while (t.one === t.anna || t.two === t.anna) t = open()
    const { host, anna, one, two, dora } = t
    mock.timers.tick(before)
    const shown = before > 5_000
    host.drop(dora)
    mock.timers.tick(60_000)
    assert.deepEqual([anna.state.view.paused, ...wait(anna)], [true, 'question', shown ? 'closed' : 'open', shown, null])
    if (back === 'same') new Client(host, 'Dora')
    else host.receive(anna, { t: 'director', id: two.id })
    assert.deepEqual(wait(one), shown ? SHOWN : OPEN)
    mock.timers.tick(shown ? 3_999 : 4_999)
    assert.deepEqual([one.game.phase, !!one.q.answer], ['question', shown])
    mock.timers.tick(1)
    if (shown) assert.equal(one.game.phase, 'board')
    else assert.deepEqual(wait(one), SHOWN)
  }
})

test('the buzzers of a removed turn player open with a clock', () => {
  let t = asked()
  while (t.turn === t.anna) t = asked()
  t.host.receive(t.anna, { t: 'kick', id: t.turn.id })
  assert.deepEqual(wait(t.two), OPEN)
})

test('reveal, skip and end stop the clock', () => {
  for (const a of ['reveal', 'skip', 'end']) {
    const { one, dora } = open()
    mock.timers.tick(2_000)
    dora.act(a)
    const { phase } = one.game
    assert.deepEqual([phase, one.game.timer], [{ reveal: 'question', skip: 'board', end: 'ranking' }[a], null])
    const sent = one.got.length
    mock.timers.tick(60_000)
    assert.deepEqual([one.game.phase, one.got.length], [phase, sent], a)
  }
})

test('time runs out on the last tile: the ranking follows', () => {
  const { ben, dora } = playing()
  for (let category = 0; category < 6; category++) for (const value of [100, 200, 300, 400, 500]) {
    dora.act('open', { category, value })
    if (category < 5 || value < 500) dora.act('skip')
  }
  dora.act('wrong')
  mock.timers.tick(5_000)
  assert.deepEqual(wait(ben), SHOWN)
  mock.timers.tick(4_000)
  assert.equal(ben.game.phase, 'ranking')
})

test('a closed game or lobby leaves no clock behind', () => {
  for (const before of [2_000, 7_000]) for (const how of ['stop', 'end']) {
    const { host, anna, ben } = open()
    mock.timers.tick(before)
    if (how === 'stop') host.receive(anna, { t: 'stop' })
    else host.end()
    const sent = ben.got.length
    mock.timers.tick(60_000)
    assert.equal(ben.got.length, sent)
  }
})

test('only the host starts, with a director and 3 people', () => {
  const host = new Host('ABC234', { load: () => [], save() {} })
  const [a, b] = [new Client(host, 'Anna'), new Client(host, 'Ben')]
  host.receive(a, { t: 'game', id: 'punktewand' })
  host.receive(a, { t: 'director', id: b.id })
  host.receive(a, { t: 'start' })
  assert.equal(a.state.view.game, null)
  new Client(host, 'Cem')
  host.receive(b, { t: 'start' })
  assert.equal(a.state.view.game, null)
  host.receive(a, { t: 'start' })
  assert.equal(a.game.phase, 'setup')
  assert.deepEqual(a.game.scores.map((s) => s.id).includes(b.id), false)
})

test('director and players pick exactly 6 categories together', () => {
  const { anna, ben, cem, dora } = table()
  const ids = bank.categories.map((c) => c.id)
  for (const [i, c] of [anna, dora, ben, anna, cem].entries()) c.act('pick', { id: ids[i] })
  assert.deepEqual(cem.game.setup!.places, [anna, dora, ben, anna, cem].map((c, i) => ({ id: ids[i], by: c.id }) as object | null).concat(null))
  dora.act('begin')
  assert.equal(dora.game.phase, 'setup')
  dora.act('pick', { id: ids[5] })
  for (const c of [anna, dora]) c.act('pick', { id: ids[6] })
  assert.deepEqual(dora.picked, ids.slice(0, 6), 'a seventh is refused')
  for (const c of [anna, ben, cem]) c.act('begin')
  assert.equal(dora.game.phase, 'setup', 'only the director begins')
  dora.act('begin')
  assert.deepEqual(anna.game.categories.map((c) => [c.name, c.topic]), bank.categories.slice(0, 6).map((c) => [c.name, null]))
  assert.ok(anna.game.categories.every((c) => c.open.length === 5 && c.open.every(Boolean)))

  const before = dora.game
  for (const c of [anna, dora]) {
    c.act('pick', { id: ids[8] })
    c.act('unpick', { id: ids[0] })
  }
  dora.act('shuffle')
  assert.deepEqual(dora.game, before, 'nothing changes after the start')
})

test('two people click the same column: it stays, and belongs to the first', () => {
  const { anna, ben, dora } = table()
  const { id } = columns[40]!
  for (const c of [ben, anna, ben, dora]) c.act('pick', { id })
  assert.deepEqual(dora.picked, [id])
  assert.equal(dora.by(id), ben.id)
})

test('players remove their own and drawn columns, the director any', () => {
  const { anna, ben, dora } = table()
  const [a, b, c] = columns.slice(100).map((x) => x.id) as [string, string, string]
  ben.act('pick', { id: a })
  dora.act('pick', { id: b })
  anna.act('unpick', { id: a })
  anna.act('unpick', { id: b })
  anna.act('unpick', { id: c })
  assert.deepEqual(dora.picked, [a, b], 'neither those of a player nor of the director')
  ben.act('unpick', { id: a })
  assert.deepEqual(dora.picked, [b])
  assert.equal(dora.game.setup!.places[1]!.id, b, 'the others keep their place')
  anna.act('pick', { id: c })
  assert.equal(dora.game.setup!.places[0]!.id, c, 'the free place is filled again')
  dora.act('unpick', { id: c })
  dora.act('shuffle')
  const drawn = dora.picked.find((id) => id !== b)!
  assert.equal(dora.by(drawn), null)
  anna.act('unpick', { id: drawn })
  assert.equal(dora.picked.length, 5)
  assert.ok(!dora.picked.includes(drawn))
})

test('only the director shuffles, and what people picked stays in its place', () => {
  const { anna, ben, dora } = table()
  const [a, b] = [columns[5]!.id, columns[200]!.id]
  anna.act('pick', { id: a })
  anna.act('shuffle')
  assert.deepEqual(dora.picked, [a])
  dora.act('pick', { id: b })
  const seen = new Set<string>()
  for (let n = 0; n < 60; n++) {
    dora.act('shuffle')
    assert.deepEqual(ben.game.setup!.places.slice(0, 2), [{ id: a, by: anna.id }, { id: b, by: dora.id }])
    assert.equal(new Set(ben.picked).size, 6)
    for (const p of ben.game.setup!.places.slice(2)) {
      assert.equal(p!.by, null)
      seen.add(p!.id)
    }
  }
  assert.ok([...seen].some((id) => id.startsWith('t-')) && [...seen].some((id) => !id.startsWith('t-')), 'draws from all columns')
})

test('picks of a kicked player count as drawn, those of an offline player stay theirs', () => {
  const { host, anna, ben, cem, dora } = table()
  const [b, c] = [columns[60]!.id, columns[70]!.id]
  ben.act('pick', { id: b })
  cem.act('pick', { id: c })
  host.drop(cem)
  assert.equal(dora.by(c), cem.id)
  anna.act('unpick', { id: c })
  host.receive(anna, { t: 'kick', id: ben.id })
  assert.deepEqual([dora.picked, dora.by(b)], [[b, c], null])
  anna.act('unpick', { id: b })
  assert.deepEqual(dora.picked, [c])
  const back = new Client(host, 'Cem')
  back.act('unpick', { id: c })
  assert.deepEqual(dora.picked, [])
})

test('each of the 354 columns can be picked while nothing is played', () => {
  const { anna, dora } = table()
  assert.equal(new Set(columns.map((c) => c.id)).size, 354)
  assert.deepEqual(dora.game.setup!.played, [])
  for (const { id } of columns) {
    anna.act('pick', { id })
    assert.deepEqual(dora.picked, [id])
    anna.act('unpick', { id })
  }
  assert.deepEqual(dora.picked, [])
})

test('a topic column is shared between "Gemischt" and its topic, and refused once a value has no question left', () => {
  const zelda = topicBank.topics.find((t) => t.id === 't-zelda')!
  const { host, anna, ben, dora } = table()
  const lobby = (id: string) => anna.state.view.topics.find((t) => t.id === id)!.left
  const restart = (topic: string) => {
    host.receive(anna, { t: 'stop' })
    host.receive(anna, { t: 'topic', id: topic })
    host.receive(anna, { t: 'start' })
  }
  const texts = (value: number) => zelda.categories[0]!.questions.filter((q) => q.value === value).map((q) => q.question)
  const asked: string[] = []
  ben.act('pick', { id: zelda.categories[0]!.id })
  dora.act('shuffle')
  // Only the picked column may come from Zelda.
  while (dora.picked.filter((id) => id.startsWith('t-zelda')).length > 1) dora.act('shuffle')
  dora.act('begin')
  assert.deepEqual([ben.game.topic, ben.game.categories[0]!.name, ben.game.categories[0]!.topic], [null, 'Figuren', 'Zelda'])
  for (const value of [100, 200, 300, 400, 500]) {
    dora.act('open', { category: 0, value })
    assert.ok(texts(value).includes(dora.q.text))
    asked.push(dora.q.text)
    dora.act('skip')
  }
  host.receive(anna, { t: 'stop' })
  assert.deepEqual([lobby('t-zelda'), lobby('mix')], [85, 5605])

  restart('t-zelda')
  assert.ok(ben.game.categories.every((c) => c.topic === null && c.open.every(Boolean)), 'a played field gets a new question')
  for (const round of [2, 3]) {
    dora.act('open', { category: 0, value: 100 })
    asked.push(dora.q.text)
    dora.act('skip')
    restart(round === 2 ? 't-zelda' : 'mix')
  }
  assert.deepEqual(asked.filter((q) => texts(100).includes(q)).sort(), texts(100).sort(), 'three different ones for 100')
  assert.deepEqual(ben.game.setup!.played, [zelda.categories[0]!.id])
  for (const c of [ben, dora]) for (const { id } of zelda.categories.slice(0, 3)) c.act('pick', { id })
  assert.deepEqual(dora.picked, zelda.categories.slice(1, 3).map((c) => c.id))
})

test('the turn player answers first, then the first buzz wins and locks the others', () => {
  const { anna, turn, one, two, dora } = asked()
  one.act('buzz')
  dora.act('buzzers')
  assert.deepEqual([dora.q.buzzed, dora.q.buzzers], [turn.id, 'closed'], 'nobody else before the ruling')
  dora.act('wrong')
  assert.deepEqual([dora.q.buzzed, dora.q.buzzers, dora.q.lockedOut, dora.score(turn)], [null, 'open', [turn.id], -300])
  assert.equal(one.q.answer, null, 'a wrong answer reveals nothing')
  dora.act('buzz')
  turn.act('buzz')
  assert.equal(dora.q.buzzed, null, 'neither the director nor the turn player')
  two.act('buzz')
  one.act('buzz')
  assert.equal(anna.q.buzzed, two.id)
})

test('the turn player is right: points at once, nobody may buzz', () => {
  const { turn, one, dora } = asked(400)
  dora.act('right')
  one.act('buzz')
  assert.deepEqual([dora.score(turn), dora.q.solvedBy, dora.q.buzzed, dora.q.buzzers], [400, turn.id, null, 'closed'])
})

test('turns go round in seat order, whoever scores, and pass over offline players', () => {
  const t = playing()
  const { host, anna, ben, cem, dora } = t
  const seats = [anna, ben, cem].map((c) => c.id)
  const first = seats.indexOf(dora.game.turnId!)
  assert.ok(first >= 0)
  for (let n = 0; n < 8; n++) {
    assert.equal(anna.game.turnId, seats[(first + n) % 3])
    dora.act('open', { category: n % 6, value: n < 6 ? 100 : 200 })
    if (n % 3 === 0) dora.act('skip')
    else {
      dora.act('wrong')
      if (n % 3 === 1) dora.act('reveal')
      else {
        [ben, cem].find((c) => c.id !== dora.game.turnId)!.act('buzz')
        dora.act('right')
      }
      dora.act('close')
    }
  }
  // Everyone at the board, Ben offline: he is never up, also not when he drops while choosing.
  while (dora.game.turnId !== ben.id) { dora.act('open', { category: dora.game.categories.findIndex((c) => c.open[4]), value: 500 }); dora.act('skip') }
  host.drop(ben)
  assert.equal(dora.game.turnId, cem.id)
  for (const next of [anna, cem, anna]) {
    dora.act('open', { category: dora.game.categories.findIndex((c) => c.open[3]), value: 400 })
    dora.act('skip')
    assert.equal(dora.game.turnId, next.id)
  }
})

test('the first turn is random', () => {
  assert.equal(new Set(Array.from({ length: 80 }, () => { const t = playing(); return up(t) === t.anna ? 0 : up(t) === t.ben ? 1 : 2 })).size, 3)
})

test('turn player offline: nobody loses points, and only then the director opens the buzzers', () => {
  const { host, turn, one, two, dora } = asked()
  dora.act('buzzers')
  assert.equal(dora.q.buzzers, 'closed')
  // The host's own link never drops, but the rules must not care who it is.
  host.drop(turn)
  assert.deepEqual([dora.q.buzzed, dora.q.buzzers], [turn.id, 'closed'], 'they may still come back')
  dora.act('buzzers')
  assert.deepEqual([dora.q.buzzed, dora.q.buzzers, dora.q.lockedOut, dora.score(turn)], [null, 'open', [], 0])
  one.act('buzz')
  dora.act('right')
  assert.equal(dora.score(one), 300)
  dora.act('close')
  assert.ok([one.id, two.id].includes(dora.game.turnId!))
})

test('turn player becomes director or is removed: the buzzers open by themselves', () => {
  for (const how of ['director', 'kick'] as const) {
    let t = asked()
    while (t.turn === t.anna) t = asked()
    const { host, anna, turn, two, dora } = t
    if (how === 'director') host.drop(dora)
    host.receive(anna, { t: how, id: turn.id })
    assert.deepEqual([anna.q.buzzed, anna.q.buzzers, anna.q.lockedOut], [null, 'open', []], how)
    assert.ok(anna.game.scores.every((s) => s.score === 0))
    const director = how === 'director' ? turn : dora
    two.act('buzz')
    director.act('right')
    director.act('close')
    // Seat order goes on from the place of the player who is gone.
    const seats = [t.anna, t.ben, t.cem]
    const next = seats.slice(seats.indexOf(turn) + 1).concat(seats).find((c) => c !== turn)
    assert.equal(anna.game.turnId, next!.id)
  }
})

test('kicked while the buzz is theirs: the buzzer is free, points and seat are gone', () => {
  const { host, anna, turn, one, two, dora } = open()
  one.act('buzz')
  host.receive(anna, { t: 'kick', id: one.id })
  assert.deepEqual([dora.q.buzzed, dora.q.buzzers], [null, 'open'])
  assert.equal(dora.game.scores.length, 2)
  two.act('buzz')
  assert.equal(dora.q.buzzed, two.id)
  dora.act('right')
  host.receive(anna, { t: 'kick', id: [turn, two].find((c) => c !== anna)!.id })
  dora.act('undo')
  dora.act('undo')
  dora.act('undo')
  assert.equal(dora.game.canUndo, false)
  assert.deepEqual(dora.game.scores, [{ id: anna.id, score: 0 }])
  assert.ok(dora.q.solvedBy === null)
  assert.ok(dora.q.buzzed === null || dora.q.buzzed === anna.id)
})

test('kicked while choosing: the next one is up. A rejoin is a new seat with 0 points', () => {
  let t = playing()
  while (up(t) !== t.ben) t = playing()
  const { host, anna, ben, cem, dora } = t
  dora.act('score', { id: ben.id, delta: 100 })
  const old = ben.id
  host.receive(anna, { t: 'kick', id: old })
  assert.equal(dora.game.turnId, cem.id)
  assert.equal(dora.game.scores.some((s) => s.id === old), false)
  const back = new Client(host, 'Ben')
  assert.notEqual(back.id, old)
  assert.equal(back.score(back), 0)
})

test('director kicked: the game pauses and the host appoints another', () => {
  for (const start of [playing, asked, open]) {
    const { host, anna, ben, cem, dora } = start()
    host.receive(anna, { t: 'kick', id: dora.id })
    assert.deepEqual([anna.state.view.paused, anna.state.view.directorId, anna.game.directorId, anna.game.secret], [true, null, null, null])
    ben.act('buzz')
    ben.act('open', { category: 1, value: 100 })
    assert.notEqual(anna.game.question?.category, 1)
    host.receive(anna, { t: 'director', id: cem.id })
    assert.equal(anna.state.view.paused, false)
    assert.deepEqual(cem.game.scores.map((s) => s.id), [anna.id, ben.id])
    if (cem.game.question) cem.act('skip')
    assert.ok([anna.id, ben.id].includes(cem.game.turnId!))
    cem.act('open', { category: 1, value: 100 })
    assert.equal(anna.q.buzzed, cem.game.turnId)
    assert.ok(cem.game.secret)
  }
})

test('right adds the value, wrong subtracts it and locks only that player out', () => {
  const { one: ben, two: cem, dora } = open(300)
  ben.act('buzz')
  dora.act('wrong')
  assert.equal(dora.score(ben), -300)
  ben.act('buzz')
  assert.equal(dora.q.buzzed, null)
  cem.act('buzz')
  assert.equal(dora.q.buzzed, cem.id)
  dora.act('right')
  assert.equal(dora.score(cem), 300)
  assert.equal(dora.q.solvedBy, cem.id)
  dora.act('right')
  assert.equal(dora.score(cem), 300, 'a second click does not count twice')
  dora.act('close')
  assert.equal(dora.game.phase, 'board')
  assert.equal(dora.game.categories[0]!.open[2], false)
})

test('undo takes back the last ruling and asks for a new one', () => {
  const { turn, one: ben, two: cem, dora } = open(200)
  ben.act('buzz')
  dora.act('undo')
  assert.deepEqual([dora.score(turn), dora.q.buzzed, dora.q.lockedOut, dora.q.buzzers], [0, turn.id, [], 'closed'], 'the turn player is up again')
  cem.act('buzz')
  assert.equal(dora.q.buzzed, turn.id)
  dora.act('right')
  dora.act('undo')
  assert.deepEqual([dora.score(turn), dora.q.buzzed, dora.q.solvedBy, dora.q.buzzers], [0, turn.id, null, 'closed'])
  dora.act('wrong')
  ben.act('buzz')
  dora.act('wrong')
  dora.act('undo')
  assert.deepEqual([dora.score(ben), dora.q.buzzed, dora.q.lockedOut, dora.q.buzzers], [0, ben.id, [turn.id], 'open'])
  dora.act('right')
  assert.equal(dora.score(ben), 200)
  dora.act('undo')
  assert.deepEqual([dora.score(ben), dora.q.buzzed, dora.q.solvedBy], [0, ben.id, null])
  dora.act('right')
  dora.act('close')
  const next = dora.game.turnId
  assert.notEqual(next, turn.id)
  dora.act('undo')
  assert.equal(dora.game.turnId, next, 'undo never changes whose turn it is')
  dora.act('open', { category: 1, value: 100 })
  dora.act('undo')
  assert.deepEqual([dora.score(ben), dora.score(turn), dora.q.buzzed], [0, 0, next], 'a closed question only returns its points')
  dora.act('undo')
  assert.equal(dora.game.canUndo, false)
  assert.equal(dora.score(cem), 0)
})

test('nobody but the director may use the director tools', () => {
  const { anna, ben, one, dora } = open()
  one.act('buzz')
  const before = dora.game
  for (const c of [anna, ben]) {
    for (const a of ['right', 'wrong', 'reveal', 'skip', 'close', 'undo', 'end', 'buzzers', 'begin', 'shuffle']) c.act(a)
    c.act('score', { id: c.id, delta: 100 })
  }
  assert.deepEqual(dora.game, before)
})

for (const kind of ['drawn', 'topic'] as const) test(`no message to a non-director contains an answer before the reveal: ${kind} columns`, () => {
  const t = kind === 'drawn' ? playing() : table()
  if (kind === 'topic') {
    for (const topic of topicBank.topics.slice(0, 6)) t.ben.act('pick', { id: topic.categories[0]!.id })
    t.dora.act('begin')
    assert.deepEqual(t.ben.game.categories.map((c) => c.topic), topicBank.topics.slice(0, 6).map((x) => x.name))
  }
  const { anna, ben, cem, dora } = t
  const others = [anna, ben, cem]
  let seen = 0
  for (let category = 0; category < 6; category++) {
    for (const value of [100, 200, 300, 400, 500]) {
      for (const c of others) c.got = []
      dora.act('open', { category, value })
      const turn = up(t)
      dora.act('wrong')
      others.find((c) => c !== turn)!.act('buzz')
      dora.act('wrong')
      dora.act('undo')
      dora.act('right')
      const { answer } = dora.game.secret!
      for (const c of others) {
        assert.ok(c.got.length >= 6)
        for (const m of c.got) {
          assert.ok(m.t === 'state')
          const g = m.view.game as PunktewandView
          assert.equal(g.secret, null)
          assert.equal(g.question!.answer, null)
          // The answer is also in no other field, except where the question's own text uses the same letters or digits.
          const { text, ...rest } = g.question!
          // Random ids are hex and can spell a year by chance, so exactly those are taken out.
          let sent = JSON.stringify([rest, g.setup, m.view.players])
          for (const p of m.view.players) sent = sent.replaceAll(p.peerId, '').replaceAll(p.id, '')
          if (answer.length > 3) assert.ok(!sent.includes(answer), `${answer} leaked: ${text}`)
        }
        seen += c.got.length
      }
      dora.act('reveal')
      for (const c of others) assert.equal(c.q.answer, answer)
      dora.act('close')
    }
  }
  assert.ok(seen > 400)
  assert.equal(anna.game.phase, 'ranking', 'the last tile leads to the ranking')
})

test('skip, score correction, end and resume', () => {
  const { ben, dora, host, anna } = asked(500)
  dora.act('close')
  assert.equal(dora.game.phase, 'question', 'an unanswered question is skipped, not closed')
  dora.act('skip')
  assert.equal(dora.game.phase, 'board')
  dora.act('open', { category: 0, value: 500 })
  assert.equal(dora.game.phase, 'board', 'a used tile stays used')
  dora.act('score', { id: ben.id, delta: 100 })
  dora.act('score', { id: ben.id, delta: 5000 })
  dora.act('score', { id: dora.id, delta: 100 })
  assert.equal(dora.score(ben), 100)
  dora.act('end')
  assert.equal(ben.game.phase, 'ranking')
  dora.act('resume')
  assert.equal(ben.game.phase, 'board')
  host.receive(ben, { t: 'stop' })
  assert.ok(ben.game)
  host.receive(anna, { t: 'stop' })
  assert.equal(ben.game, null)
})

test('a dropped player keeps seat and points, also after leaving by mistake', () => {
  const { host, one: ben, dora } = open(400)
  const name = ben.state.view.players.find((p) => p.id === ben.id)!.name
  const id = ben.id
  ben.act('buzz')
  dora.act('right')
  host.drop(ben)
  assert.equal(dora.score(ben), 400)
  const back = new Client(host, name)
  assert.equal(back.id, id)
  assert.equal(back.score(back), 400)
  host.receive(back, { t: 'leave' })
  assert.equal(new Client(host, name).id, id)
})

test('without the director the game pauses and the host may appoint another', () => {
  let t = open(100)
  while (t.turn !== t.ben) t = open(100)
  const { host, anna, ben, cem, dora } = t
  host.receive(anna, { t: 'director', id: cem.id })
  assert.equal(anna.state.view.directorId, dora.id, 'not while the director is there')
  host.drop(dora)
  assert.equal(anna.state.view.paused, true)
  anna.act('buzz')
  assert.equal(anna.q.buzzed, null)
  host.receive(ben, { t: 'director', id: ben.id })
  assert.equal(anna.state.view.directorId, dora.id)
  host.receive(anna, { t: 'director', id: cem.id })
  assert.equal(anna.state.view.paused, false)
  assert.ok(cem.game.secret)
  const back = new Client(host, 'Dora')
  assert.equal(back.game.secret, null)
  back.act('buzz')
  assert.equal(cem.q.buzzed, dora.id, 'the former director plays on')
})

test('a player who becomes director while answering is no longer up', () => {
  const { host, anna, one, two, dora } = open()
  one.act('buzz')
  host.drop(dora)
  host.receive(anna, { t: 'director', id: one.id })
  assert.equal(anna.q.buzzed, null)
  two.act('buzz')
  assert.equal(one.q.buzzed, two.id)
})

test('a topic is one whole wall, lasts three rounds without a repeat, and cannot start when played out', () => {
  const minecraft = topicBank.topics.find((t) => t.id === 't-minecraft')!
  const { host, anna, ben, dora } = table()
  const lobby = () => anna.state.view
  const left = () => lobby().topics.find((t) => t.id === minecraft.id)!.left
  const start = () => { host.receive(anna, { t: 'stop' }); host.receive(anna, { t: 'start' }) }
  host.receive(anna, { t: 'topic', id: minecraft.id })
  assert.equal(lobby().topicId, 'mix', 'not while a game runs')
  host.receive(anna, { t: 'stop' })
  host.receive(ben, { t: 'topic', id: minecraft.id })
  host.receive(anna, { t: 'topic', id: 'nothing' })
  assert.equal(lobby().topicId, 'mix', 'only the host, and only what exists')
  host.receive(anna, { t: 'topic', id: minecraft.id })
  assert.equal(left(), 90)
  start()
  assert.deepEqual([ben.game.phase, ben.game.topic, ben.game.categories.map((c) => c.name)], ['board', 'Minecraft', minecraft.categories.map((c) => c.name)])

  const asked: string[] = []
  const play = (category: number, value: number) => {
    for (const c of [anna, ben]) c.got = []
    dora.act('open', { category, value })
    asked.push(dora.q.text)
    const { answer } = dora.game.secret!
    for (const m of [...anna.got, ...ben.got]) {
      assert.ok(m.t === 'state')
      const g = m.view.game as PunktewandView
      assert.deepEqual([g.secret, g.question!.answer], [null, null], `${answer} leaked`)
    }
    dora.act('skip')
  }
  play(2, 300)
  start()
  assert.equal(ben.game.categories[2]!.open[2], true, 'the played tile has a new question in the next game')
  for (let round = 1; round <= 3; round++) {
    for (let category = 0; category < 6; category++) for (const value of [100, 200, 300, 400, 500]) if (round < 3 || category !== 2 || value !== 300) play(category, value)
    assert.equal(ben.game.phase, 'ranking')
    start()
    if (round === 2) assert.deepEqual(ben.game.categories.map((c) => c.open[2]), [true, true, false, true, true, true], 'only a tile without a question left stays empty')
  }
  assert.equal(asked.length, 90)
  assert.equal(new Set(asked).size, 90)
  assert.equal(anna.state.view.game, null)
  assert.equal(left(), 0)
  host.receive(anna, { t: 'topic', id: 'mix' })
  host.receive(anna, { t: 'start' })
  assert.equal(ben.game.phase, 'setup')
})

test('questions never repeat in a lobby session, and old ones come back after a reset', () => {
  const old = bank.categories[0]!.questions.filter((q) => q.value === 100).map((q) => q.id)
  const { host, anna, dora, saved } = table(old)
  assert.equal(anna.state.view.resettable, 5)
  assert.deepEqual(dora.game.setup!.played, [bank.categories[0]!.id])
  dora.act('pick', { id: bank.categories[0]!.id })
  assert.deepEqual(dora.picked, [])

  const texts: string[] = []
  // Every category holds five games, so play the same six five times.
  for (let round = 0; round < 5; round++) {
    for (const c of bank.categories.slice(1, 7)) dora.act('pick', { id: c.id })
    dora.act('begin')
    for (let category = 0; category < 6; category++) {
      for (const value of [100, 200, 300, 400, 500]) {
        dora.act('open', { category, value })
        texts.push(dora.q.text)
        dora.act('skip')
      }
    }
    host.receive(anna, { t: 'stop' })
    if (round === 0) host.receive(anna, { t: 'reset' })
    host.receive(anna, { t: 'start' })
  }
  assert.equal(new Set(texts).size, 150)
  assert.deepEqual(dora.game.setup!.played, bank.categories.slice(1, 7).map((c) => c.id), 'reset brings the old ones back, but not those of this session')
  assert.equal(saved().length, 150)
})

test('malformed column ids change nothing during setup', () => {
  const { ben, dora } = table()
  ben.act('pick', { id: columns[0]!.id })
  const before = dora.game
  for (const c of [ben, dora]) {
    for (const a of ['pick', 'unpick']) {
      for (const id of [undefined, null, 0, NaN, '', 'nothing', 'constructor', 't-zelda', {}, [columns[1]!.id], [columns[0]!.id]]) c.act(a, { id })
    }
  }
  assert.deepEqual(dora.game, before)
})

test('malformed actions change nothing and never crash the host', () => {
  const { host, dora } = playing()
  const before = dora.game
  for (const action of [null, 1, 'open', [], {}, { a: 'open', category: 'length', value: 100 }, { a: 'open', category: -1, value: 100 }, { a: 'open', category: 0, value: 150 }, { a: 'score', id: {}, delta: 100 }, { a: 'constructor' }]) {
    host.receive(dora, { t: 'act', action })
  }
  assert.deepEqual(dora.game, before)
})
