import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { distance, fromHex, fromHsv, toHex, toHsv } from '../src/games/punktewand/color.ts'
import { ownQuestions, readyTasks } from '../src/games/punktewand/own.ts'
import pictureBank from '../src/games/punktewand/pictures.json' with { type: 'json' }
import bank from '../src/games/punktewand/questions.json' with { type: 'json' }
import topicBank from '../src/games/punktewand/topics.json' with { type: 'json' }
import { columns } from '../src/games/punktewand/rules.ts'
import type { PunktewandView } from '../src/games/punktewand/rules.ts'
import { find, groups } from '../src/games/punktewand/screen.ts'
import { Host } from '../src/net/host.ts'
import type { ToClient } from '../src/net/protocol.ts'
import { BaseClient, RUBBISH } from './client.ts'
import { bundled } from './webp.ts'

readyTasks().push(...bundled)

class Client extends BaseClient {
  get game() { return this.state.view.game as PunktewandView }
  get q() { return this.game.question! }
  get c() { return this.game.color! }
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
  assert.deepEqual([dora.score(turn), dora.score(one), dora.score(two)], [-150, 0, 0])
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
  for (const category of [5, 4, 3, 2, 1, 0]) for (const value of [100, 200, 300, 400, 500]) {
    dora.act('open', { category, value })
    if (category > 0 || value < 500) dora.act('skip')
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

test('director and players pick exactly 5 categories together, and the colour game is always the sixth', () => {
  const { anna, ben, cem, dora } = table()
  const ids = bank.categories.map((c) => c.id)
  for (const [i, c] of [anna, dora, ben, cem].entries()) c.act('pick', { id: ids[i] })
  assert.deepEqual(cem.game.setup!.places, [anna, dora, ben, cem].map((c, i) => ({ id: ids[i], by: c.id }) as object | null).concat(null))
  dora.act('begin')
  assert.equal(dora.game.phase, 'setup')
  dora.act('pick', { id: ids[4] })
  for (const c of [anna, dora]) c.act('pick', { id: ids[6] })
  assert.deepEqual(dora.picked, ids.slice(0, 5), 'a sixth is refused')
  for (const c of [anna, ben, cem]) c.act('begin')
  assert.equal(dora.game.phase, 'setup', 'only the director begins')
  dora.act('begin')
  assert.deepEqual(anna.game.categories.map((c) => [c.name, c.topic, c.kind]), [...bank.categories.slice(0, 5).map((c) => [c.name, null, null]), ['Farbtreffer', null, 'color']])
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
  assert.equal(dora.picked.length, 4)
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
    assert.equal(new Set(ben.picked).size, 5)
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

test('each of the 362 columns can be picked while nothing is played', () => {
  const { anna, dora } = table()
  assert.equal(new Set(columns.map((c) => c.id)).size, 362)
  assert.deepEqual(dora.game.setup!.played, [])
  for (const { id } of columns) {
    anna.act('pick', { id })
    assert.deepEqual(dora.picked, [id])
    anna.act('unpick', { id })
  }
  assert.deepEqual(dora.picked, [])
})

test('a topic column shows its topic, and is refused once a value has no question left', () => {
  const zelda = topicBank.topics.find((t) => t.id === 't-zelda')!
  const [figuren] = zelda.categories
  const { host, anna, ben, dora } = table()
  const texts = figuren!.questions.filter((q) => q.value === 100).map((q) => q.question)
  const asked: string[] = []
  for (let round = 0; round < 3; round++) {
    ben.act('pick', { id: figuren!.id })
    dora.act('shuffle')
    dora.act('begin')
    assert.deepEqual([ben.game.categories[0]!.name, ben.game.categories[0]!.topic], ['Figuren', 'Zelda'])
    dora.act('open', { category: 0, value: 100 })
    asked.push(dora.q.text)
    host.receive(anna, { t: 'stop' })
    host.receive(anna, { t: 'start' })
  }
  assert.deepEqual(asked.sort(), texts.sort(), 'three different ones for 100')
  assert.deepEqual(ben.game.setup!.played, [figuren!.id])
  for (const c of [ben, dora]) for (const { id } of zelda.categories.slice(0, 3)) c.act('pick', { id })
  assert.deepEqual(dora.picked, zelda.categories.slice(1, 3).map((c) => c.id))
})

test('the turn player answers first, then the first buzz wins and locks the others', () => {
  const { anna, turn, one, two, dora } = asked()
  one.act('buzz')
  dora.act('buzzers')
  assert.deepEqual([dora.q.buzzed, dora.q.buzzers], [turn.id, 'closed'], 'nobody else before the ruling')
  dora.act('wrong')
  assert.deepEqual([dora.q.buzzed, dora.q.buzzers, dora.q.lockedOut, dora.score(turn)], [null, 'open', [turn.id], -150])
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
    dora.act('open', { category: n % 5, value: n < 5 ? 100 : 200 })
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

test('right adds the value, wrong subtracts half of it and locks only that player out', () => {
  const { one: ben, two: cem, dora } = open(300)
  ben.act('buzz')
  dora.act('wrong')
  assert.equal(dora.score(ben), -150)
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
  assert.equal(dora.score(ben), -100)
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

for (const kind of ['drawn', 'topic', 'picture'] as const) test(`no message to a non-director contains an answer before the reveal: ${kind} columns`, () => {
  const t = kind === 'drawn' ? playing() : table()
  if (kind === 'topic') {
    for (const topic of topicBank.topics.slice(0, 5)) t.ben.act('pick', { id: topic.categories[0]!.id })
    t.dora.act('begin')
    assert.deepEqual(t.ben.game.categories.map((c) => c.topic), [...topicBank.topics.slice(0, 5).map((x) => x.name), null])
  }
  if (kind === 'picture') {
    for (const { id } of pictureBank.categories.slice(-5)) t.ben.act('pick', { id })
    t.dora.act('begin')
    assert.deepEqual(t.ben.game.categories.map((c) => c.kind), ['picture', 'picture', 'picture', 'picture', 'picture', 'color'])
  }
  const { anna, ben, cem, dora } = t
  const others = [anna, ben, cem]
  let seen = 0
  for (const value of [100, 200, 300, 400, 500]) {
    dora.act('open', { category: 5, value })
    dora.act('skip')
  }
  for (let category = 0; category < 5; category++) {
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
          // A drawn category can be one with pictures too.
          assert.equal(!!g.question!.image, g.categories[category]!.kind === 'picture')
          if (g.question!.image) assert.match(g.question!.image, /^bild-\d{3}\.webp$/, 'the file name gives nothing away')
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

test('questions never repeat in a lobby session, and old ones come back after a reset', () => {
  const old = bank.categories[0]!.questions.filter((q) => q.value === 100).map((q) => q.id)
  const { host, anna, dora, saved } = table(old)
  assert.equal(anna.state.view.resettable, 5)
  assert.deepEqual(dora.game.setup!.played, [bank.categories[0]!.id])
  dora.act('pick', { id: bank.categories[0]!.id })
  assert.deepEqual(dora.picked, [])

  const texts: string[] = []
  // Every category holds five games, so play the same five five times.
  for (let round = 0; round < 5; round++) {
    for (const c of bank.categories.slice(1, 6)) dora.act('pick', { id: c.id })
    dora.act('begin')
    for (let category = 0; category < 6; category++) {
      for (const value of [100, 200, 300, 400, 500]) {
        dora.act('open', { category, value })
        if (category < 5) texts.push(dora.q.text)
        dora.act('skip')
      }
    }
    host.receive(anna, { t: 'stop' })
    if (round === 0) host.receive(anna, { t: 'reset' })
    host.receive(anna, { t: 'start' })
  }
  assert.equal(new Set(texts).size, 125)
  assert.deepEqual(dora.game.setup!.played, bank.categories.slice(1, 6).map((c) => c.id), 'reset brings the old ones back, but not those of this session')
  assert.equal(saved().length, 125 + Math.min(25, bundled.length), 'five colour tasks a game, until all were played')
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

/** Everyone is mixing the colour of the same thing. `target` is what only the director sees. */
function mixing(value = 300) {
  const t = playing()
  t.dora.act('open', { category: 5, value })
  return { ...t, target: fromHex(t.dora.c.target!), scores: () => [t.anna, t.ben, t.cem].map((c) => c.score(c)) }
}
/** The same colour with a little more or less blue. */
const near = (color: number, by: number) => (color & 255) + by <= 255 ? color + by : color - by

test('colours: distances in Oklab, and the picker finds every colour again', () => {
  assert.equal(distance(0x000000, 0xffffff), 1)
  assert.equal(distance(0x123456, 0x123456), 0)
  // Ottosson's values for pure red and blue: (0.628, 0.225, 0.126) and (0.452, -0.032, -0.312).
  assert.equal(distance(0xff0000, 0x0000ff), 0.537)
  for (let n = 0; n <= 0xffffff; n += 4_099) {
    const { h, s, v } = toHsv(n)
    assert.equal(fromHsv(h, s, v), n, toHex(n))
  }
  assert.equal(fromHsv(1, 1, 1), 0xff0000, 'the right end of the slider')
})

test('the closest colour gets the full points, nobody loses any, and the result waits for the director', () => {
  const { anna, ben, cem, dora, target, scores } = mixing(400)
  const turn = dora.game.turnId
  assert.deepEqual([ben.game.phase, ben.game.question, ben.c.value, ben.game.timer!.left], ['color', null, 400, 30_000])
  ben.act('buzz')
  dora.act('right')
  assert.equal(ben.game.phase, 'color', 'no buzzer, no ruling')
  anna.act('lock', { value: target ^ 0x808080 })
  ben.act('lock', { value: near(target, 6) })
  cem.act('lock', { value: near(target, 40) })
  for (const c of [anna, ben, cem, dora]) {
    const { picks, target: shown, measured } = c.c
    assert.deepEqual([shown, picks!.map((p) => [p.id, p.won])], [toHex(target), [[ben.id, true], [cem.id, false], [anna.id, false]]])
    assert.ok(measured && picks![0]!.match >= 98 && picks![0]!.match > picks![1]!.match && picks![1]!.match > picks![2]!.match)
  }
  assert.deepEqual([scores(), dora.game.timer], [[0, 400, 0], null])
  for (const a of ['reveal', 'skip']) dora.act(a)
  mock.timers.tick(60_000)
  assert.deepEqual([ben.game.phase, scores()], ['color', [0, 400, 0]])
  dora.act('close')
  const seats = [anna.id, ben.id, cem.id]
  assert.deepEqual([ben.game.phase, ben.game.color, dora.game.turnId], ['board', null, seats[(seats.indexOf(turn!) + 1) % 3]], 'the next one is up as usual')
  assert.equal(ben.game.categories[5]!.open[3], false)
})

test('equal distances: all of them get the points, and undo takes them from all', () => {
  const { anna, ben, cem, dora, target, scores } = mixing(500)
  for (const c of [anna, cem]) c.act('lock', { value: near(target, 9) })
  ben.act('lock', { value: near(target, 90) })
  assert.deepEqual([scores(), ben.c.picks!.map((p) => p.won)], [[500, 0, 500], [true, true, false]])
  dora.act('undo')
  assert.deepEqual([scores(), ben.c.picks!.map((p) => p.won), dora.game.canUndo], [[0, 0, 0], [false, false, false], false])
  dora.act('close')
  assert.equal(ben.game.phase, 'board')
})

test('undo also works from the wall, and never opens the round again', () => {
  const { ben, dora, target, scores } = mixing()
  ben.act('lock', { value: target })
  dora.act('reveal')
  dora.act('close')
  dora.act('open', { category: 0, value: 100 })
  dora.act('undo')
  assert.deepEqual([scores(), dora.game.phase, dora.q.buzzed], [[0, 0, 0], 'question', dora.game.turnId])
})

test('time up: the last colour counts, locked or not, and who never touched the picker does not take part', () => {
  const { anna, ben, cem, dora, target, scores } = mixing()
  const sent = [anna, ben, cem].map((c) => c.got.length)
  for (const value of [1, 2, target]) {
    ben.act('color', { value })
    assert.deepEqual(dora.c.live, [{ id: ben.id, value }], 'the director watches')
  }
  assert.deepEqual([anna, ben, cem].map((c) => c.got.length), sent, 'trying out is no other player\'s business')
  anna.act('lock', { value: target ^ 0x404040 })
  assert.deepEqual([dora.c.locked, cem.c.mine], [[anna.id], { value: null, locked: false }])
  mock.timers.tick(29_999)
  assert.equal(ben.c.picks, null)
  mock.timers.tick(1)
  assert.deepEqual([ben.c.picks!.map((p) => p.id), scores()], [[ben.id, anna.id], [0, 300, 0]])
})

test('nobody picks: no points, and the round still ends', () => {
  const { ben, dora, scores } = mixing()
  mock.timers.tick(30_000)
  assert.deepEqual([ben.c.picks, scores(), dora.game.canUndo], [[], [0, 0, 0], false])
  dora.act('close')
  assert.equal(ben.game.phase, 'board')
})

test('all connected players locked: over at once, and the colour of an offline player still counts', () => {
  const { host, anna, ben, cem, target } = mixing()
  cem.act('color', { value: target })
  anna.act('lock', { value: 0 })
  ben.act('lock', { value: 0xffffff })
  assert.equal(ben.c.picks, null, 'Cem is still trying')
  host.drop(cem)
  assert.deepEqual([ben.c.picks![0]!.id, ben.c.picks!.length, ben.score(cem)], [cem.id, 3, 300])
})

test('the director ends the time early, or skips without points', () => {
  const early = mixing()
  early.ben.act('color', { value: early.target })
  early.dora.act('reveal')
  assert.deepEqual([early.scores(), early.dora.game.timer], [[0, 300, 0], null])
  for (const a of ['skip', 'end']) {
    const { ben, dora, scores, target } = mixing()
    ben.act('lock', { value: target })
    for (const x of ['close', 'begin']) dora.act(x)
    assert.equal(ben.game.phase, 'color', 'not finished, so it can only be skipped')
    dora.act(a)
    mock.timers.tick(60_000)
    assert.deepEqual([ben.game.phase, ben.game.color, scores()], [a === 'skip' ? 'board' : 'ranking', null, [0, 0, 0]])
  }
})

test('late, second and malformed colours change nothing', () => {
  const { host, anna, ben, cem, dora, target } = mixing()
  for (const value of [undefined, null, NaN, -1, 1.5, 0x1000000, '255', {}, [255]]) for (const a of ['color', 'lock']) ben.act(a, { value })
  for (const action of RUBBISH) host.receive(ben, { t: 'act', action })
  for (const a of ['color', 'lock']) dora.act(a, { value: target })
  for (const c of [ben, cem]) for (const a of ['reveal', 'skip', 'close', 'undo', 'end']) c.act(a)
  assert.deepEqual([ben.c.mine, dora.c.locked, dora.c.mine, ben.c.picks], [{ value: null, locked: false }, [], null, null])
  ben.act('lock', { value: 0 })
  ben.act('lock', { value: target })
  ben.act('color', { value: target })
  assert.equal(ben.c.mine!.value, 0, 'locked is locked')
  dora.act('reveal')
  const before = dora.game
  for (const c of [anna, cem]) c.act('lock', { value: target })
  assert.deepEqual(dora.game, before)
})

test('the pick of a kicked player is gone', () => {
  const { host, anna, ben, cem, dora, target } = mixing()
  ben.act('lock', { value: target })
  anna.act('color', { value: target ^ 0x202020 })
  host.receive(anna, { t: 'kick', id: ben.id })
  assert.deepEqual(dora.c.locked, [])
  cem.act('lock', { value: target ^ 0x808080 })
  dora.act('reveal')
  assert.deepEqual([dora.c.picks!.map((p) => p.id), anna.score(anna)], [[anna.id, cem.id], 300])
})

test('the director is lost: the clock stops, 30 seconds start over, picks stay, and who saw the colour is out', () => {
  for (const back of ['same', 'other'] as const) {
    const { host, anna, ben, cem, dora, target } = mixing()
    ben.act('color', { value: target })
    cem.act('lock', { value: target ^ 0x808080 })
    mock.timers.tick(20_000)
    host.drop(dora)
    mock.timers.tick(60_000)
    assert.deepEqual([anna.state.view.paused, anna.game.timer, anna.c.picks], [true, null, null])
    const next = back === 'same' ? new Client(host, 'Dora') : cem
    if (back === 'other') {
      host.receive(anna, { t: 'director', id: cem.id })
      const old = new Client(host, 'Dora')
      assert.deepEqual([old.c.mine, old.c.target, old.c.name, old.c.live], [null, null, null, null])
      old.act('lock', { value: target })
      assert.deepEqual(cem.c.locked, [], 'neither the new nor the former director takes part')
      assert.equal(cem.c.target, toHex(target))
    }
    assert.equal(ben.game.timer!.left, 30_000)
    assert.equal(ben.c.mine!.value, target)
    mock.timers.tick(29_999)
    assert.equal(ben.c.picks, null)
    mock.timers.tick(1)
    assert.deepEqual([ben.c.picks!.map((p) => p.id), next.score(ben)], [back === 'same' ? [ben.id, cem.id] : [ben.id], 300])
  }
})

test('no player receives the target colour or another player\'s pick before the reveal', () => {
  const { host, anna, ben, dora, ...t } = playing()
  let { cem } = t
  for (const value of [100, 200, 300, 400, 500]) {
    for (const c of [anna, ben, cem, dora]) c.got = []
    dora.act('open', { category: 5, value })
    const target = fromHex(dora.c.target!)
    const task = bundled.find((x) => x.name === dora.c.name)!
    const picks = new Map([[anna, near(target, 21)], [ben, near(target, 33)]])
    for (const [c, pick] of picks) c.act('color', { value: pick })
    // Each of them makes the host send a new state to everyone.
    ben.act('lock', { value: picks.get(ben)! })
    anna.act('lock', { value: picks.get(anna)! })
    dora.act('score', { id: cem.id, delta: 100 })
    host.drop(cem)
    // Cem was the last one, so the round is over from here on.
    for (const c of [anna, ben, cem]) {
      const secret = c.got.filter((m) => m.t === 'state' && (m.view.game as PunktewandView).color?.picks === null)
      assert.ok(secret.length >= 4)
      const others = [...picks].filter(([x]) => x !== c).map(([, pick]) => pick)
      for (const m of secret) {
        assert.ok(m.t === 'state')
        const { color, ...rest } = m.view.game as PunktewandView
        assert.deepEqual([color!.target, color!.measured, color!.picks, color!.live, color!.name, color!.pictures.full], [null, null, null, null, null, null])
        assert.deepEqual(Object.keys(color!).sort(), ['category', 'live', 'locked', 'measured', 'mine', 'name', 'pictures', 'picks', 'size', 'target', 'value'].sort())
        assert.ok(color!.mine!.value === null || color!.mine!.value === picks.get(c), 'only the own pick')
        let sent = JSON.stringify([rest, { ...color, mine: null }, m.view.players]).toLowerCase()
        for (const p of m.view.players) sent = sent.replaceAll(p.peerId, '').replaceAll(p.id, '')
        // Random names can contain a colour by chance.
        for (const name of Object.values(color!.pictures)) if (name) sent = sent.replaceAll(name, '')
        for (const n of [target, ...others]) assert.ok(!sent.includes(String(n)) && !sent.includes(toHex(n).slice(1).toLowerCase()), `${toHex(n)} leaked`)
        for (const word of [task.id, task.source, task.measured, task.name, task.file]) assert.ok(!sent.includes(word.toLowerCase()), `${word} leaked`)
      }
    }
    // Only the director sees who mixes what.
    const live = dora.got.flatMap((m) => (m.t === 'state' && (m.view.game as PunktewandView).color?.live) || [])
    for (const [c, pick] of picks) assert.ok(live.some((p) => p.id === c.id && p.value === pick))
    // The full picture is on its way to nobody before the state that ends the round is next.
    for (const c of [anna, ben, dora]) {
      const at = c.got.findIndex((m) => m.t === 'picture' && task.full.startsWith(m.data))
      const over = c.got.findIndex((m) => m.t === 'state' && (m.view.game as PunktewandView).color?.picks)
      assert.ok(at > 0 && at < over && c.got.slice(0, at).filter((m) => m.t === 'state').every((m) => !(m.view.game as PunktewandView).color?.picks))
      assert.ok(c.got.slice(at, over).every((m) => m.t === 'picture'))
    }
    assert.ok(ben.c.picks && ben.c.target)
    cem = new Client(host, 'Cem')
    dora.act('close')
  }
})

/** The pictures a player got, put together again. */
const sentTo = (c: Client) => {
  const all = new Map<string, string>()
  for (const m of c.got) if (m.t === 'picture') all.set(m.name, (m.at ? all.get(m.name)! : '') + m.data)
  return all
}

test('everyone gets the greyed picture and the mask at the start, the full one only at the reveal, a late player too', () => {
  const { host, anna, ben, cem, dora, ...t } = mixing()
  const task = bundled.find((x) => x.name === dora.c.name)!
  const { grey, mask, full } = ben.c.pictures
  assert.equal(full, null)
  assert.equal(new Set([grey, mask]).size, 2)
  const early = [[grey, task.grey], [mask, task.mask]]
  for (const c of [anna, ben, cem, dora]) assert.deepEqual([...sentTo(c)], early)
  ben.act('color', { value: t.target })
  const late = new Client(host, 'Emil')
  host.drop(cem)
  const again = new Client(host, 'Cem')
  for (const c of [late, again]) assert.deepEqual([[...sentTo(c)], c.c.mine], [early, { value: null, locked: false }])
  assert.equal(ben.got.filter((m) => m.t === 'picture' && m.at === 0).length, 2, 'nothing is sent twice')
  dora.act('reveal')
  for (const c of [anna, ben, late, again, dora]) {
    assert.deepEqual([...sentTo(c)], [...early, [c.c.pictures.full, task.full]])
    assert.ok(c.got.every((m: ToClient) => m.t !== 'picture' || JSON.stringify(m).length < 16_300), 'fits the channel')
    assert.equal(c.c.name, task.name)
  }
})

test('the pictures get new names every time', () => {
  const [a, b] = [mixing(), mixing()]
  assert.ok(Object.values(a.ben.c.pictures).every((name) => name === null || !Object.values(b.ben.c.pictures).includes(name)))
})

test('private tasks come first, and without their files the bundled ones fill the column', (t) => {
  const names = () => { const { dora } = mixing(300); return dora.c.name }
  for (let i = 0; i < 5; i++) assert.ok(bundled.map((x) => x.name).includes(names()!))
  readyTasks().push({ ...bundled[0]!, id: 'farbe-privat', value: 300, name: 'Privat', free: false })
  t.after(() => readyTasks().pop())
  for (let i = 0; i < 5; i++) assert.equal(names(), 'Privat')
  assert.deepEqual(ownQuestions(), [])
})

test('the colour column is never empty: played tasks come back, the one played longest ago first', () => {
  const { host, anna, dora } = table()
  const of = (value: number) => bundled.filter((x) => x.value === value).length
  const seen: string[] = []
  for (let round = 0; round < of(300) * 2; round++) {
    dora.act('shuffle')
    dora.act('begin')
    assert.deepEqual(dora.game.categories[5]!.open, [true, true, true, true, true])
    dora.act('open', { category: 5, value: 300 })
    seen.push(dora.c.name!)
    host.receive(anna, { t: 'stop' })
    host.receive(anna, { t: 'start' })
  }
  assert.equal(new Set(seen.slice(0, of(300))).size, of(300))
  assert.deepEqual(seen.slice(of(300)), seen.slice(0, of(300)))
})

test('the last tile is a colour: the ranking follows', () => {
  const { ben, dora } = playing()
  for (let category = 0; category < 6; category++) for (const value of [100, 200, 300, 400, 500]) {
    dora.act('open', { category, value })
    if (category < 5 || value < 500) dora.act('skip')
  }
  ben.act('lock', { value: 0 })
  dora.act('reveal')
  dora.act('close')
  assert.deepEqual([ben.game.phase, ben.score(ben)], ['ranking', 500])
})

test('the picker shows every column exactly once, and search finds them in all groups', () => {
  const shown = groups.flatMap((g) => g.blocks.flatMap((b) => b.columns))
  assert.deepEqual(shown.map((c) => c.column.id).sort(), columns.map((c) => c.id).sort())
  assert.deepEqual(groups.map((g) => g.name), ['Bilderrätsel', 'Gaming', 'Film & Serien', 'Musik & Netz', 'Wissen', 'Welt', 'Alltag'])
  assert.equal(shown.filter((c) => c.label === 'Querbeet').length, 18)
  assert.equal(groups.flatMap((g) => g.blocks).filter((b) => b.name === 'Weitere').flatMap((b) => b.columns).length, 12)
  for (const { blocks } of groups) for (const b of blocks) for (const [i, c] of b.columns.entries()) if (c.label === 'Querbeet') assert.deepEqual([i, c.column.name], [0, b.name])
  const ids = (typed: string) => find(typed).flatMap((b) => b.columns.map((c) => c.column.id))
  assert.equal(ids('MINECRAFT').length, 7)
  assert.deepEqual(ids('  pokemon querbeet '), ['pokemon'])
  assert.deepEqual(ids('logo nah'), ['logonah'])
  assert.ok(ids('fussball').length >= 6 && ids('körper').length >= 6)
  assert.deepEqual(ids('gibtesnicht'), [])
})

/** Zoe directs, Anna hosts and plays. `teams` is the team of each player in seat order. */
function crews(teams: number[], start = true) {
  const host = new Host('ABC234', { load: () => [], save() {} })
  const all = ['Anna', 'Ben', 'Cem', 'Emil', 'Finn'].slice(0, teams.length).map((n) => new Client(host, n))
  const dora = new Client(host, 'Zoe')
  host.receive(all[0]!, { t: 'game', id: 'punktewand' })
  host.receive(all[0]!, { t: 'director', id: dora.id })
  host.receive(all[0]!, { t: 'start' })
  dora.act('mode', { id: 'teams' })
  dora.act('teams', { value: Math.max(...teams) + 1 })
  all.forEach((c, i) => c.act('team', { id: c.id, value: teams[i] }))
  dora.act('shuffle')
  if (start) dora.act('begin')
  const nameOf = (id: string | null) => dora.state.view.players.find((p) => p.id === id)?.name ?? null
  return {
    host, all, dora, nameOf,
    up: () => nameOf(dora.game.turnId),
    scores: () => all.map((c) => dora.score(c)),
    teams: () => dora.game.teamScores,
    /** Opens tiles and skips them until this one is up. */
    until(name: string) {
      for (let category = 0; category < 5; category++) for (const value of [100, 200]) {
        if (nameOf(dora.game.turnId) === name) return
        dora.act('open', { category, value })
        dora.act('skip')
      }
      assert.equal(nameOf(dora.game.turnId), name)
    },
  }
}
const open4 = (t: ReturnType<typeof crews>, category = 4, value = 400) => t.dora.act('open', { category, value })

test('teams: five columns and a team for everyone are needed, and everyone picks columns all the time', () => {
  const t = crews([0, 1, 1], false)
  const [anna, ben, cem] = t.all as [Client, Client, Client]
  assert.deepEqual([anna.game.fits, anna.game.teams!.lists.map((l) => l.length)], [true, [1, 2]])
  ben.act('mode', { id: 'alle' })
  ben.act('team', { id: anna.id, value: 1 })
  ben.act('split')
  ben.act('teams', { value: 3 })
  assert.deepEqual([anna.game.mode, anna.game.teams!.lists.length, anna.game.teams!.lists[0]], ['teams', 2, [anna.id]])
  t.dora.act('teams', { value: 3 })
  t.dora.act('begin')
  assert.deepEqual([anna.game.phase, anna.game.fits], ['setup', false], 'the third team is empty')
  t.dora.act('team', { id: cem.id, value: 2 })
  const [, drawn] = anna.picked
  ben.act('unpick', { id: drawn })
  t.dora.act('begin')
  assert.deepEqual([anna.game.phase, anna.game.fits], ['setup', true], 'a column is missing')
  cem.act('pick', { id: drawn })
  t.dora.act('begin')
  assert.deepEqual([anna.game.phase, anna.game.teamScores, anna.game.teams], ['board', [0, 0, 0], null])
  t.dora.act('mode', { id: 'alle' })
  assert.equal(anna.game.mode, 'teams')
})

test('teams: a mode changed back plays as before, without team scores', () => {
  const t = crews([0, 1, 1], false)
  t.dora.act('mode', { id: 'alle' })
  t.dora.act('begin')
  assert.deepEqual([t.dora.game.phase, t.dora.game.teamScores, t.dora.game.scores.some((s) => 'team' in s)], ['board', [], false])
})

test('teams: the turn goes from team to team, and inside a team from person to person', () => {
  const t = crews([0, 0, 1, 0, 1])
  t.until('Anna')
  const order: (string | null)[] = []
  for (const value of [300, 400, 500]) for (let category = 0; category < 4; category++) {
    order.push(t.up())
    open4(t, category, value)
    assert.equal(t.nameOf(t.dora.q.buzzed), order.at(-1), 'answers first')
    t.dora.act('skip')
  }
  const blue = order.filter((_, i) => i % 2 === 0)
  const red = order.filter((_, i) => i % 2 === 1)
  assert.deepEqual(blue, ['Anna', 'Ben', 'Emil', 'Anna', 'Ben', 'Emil'])
  assert.deepEqual(new Set(red), new Set(['Cem', 'Finn']))
  assert.ok(red.every((n, i) => !i || n !== red[i - 1]))
})

test('teams: offline members and teams without anyone online are passed over', () => {
  const t = crews([0, 1, 1, 2, 2])
  t.until('Anna')
  const [, ben, cem, emil, finn] = t.all as [Client, Client, Client, Client, Client]
  t.host.drop(emil)
  t.host.drop(finn)
  const next = () => { open4(t, t.dora.game.categories.findIndex((c) => c.open[4]), 500); t.dora.act('skip'); return t.up() }
  const first = next()
  assert.ok(first === 'Ben' || first === 'Cem')
  assert.equal(next(), 'Anna', 'the third team is offline')
  const other = next()
  assert.ok(other !== first && other !== 'Anna')
  t.host.drop(other === 'Ben' ? ben : cem)
  assert.equal(t.up(), first, 'the turn stays with the team')
  t.host.drop(first === 'Ben' ? ben : cem)
  assert.equal(t.up(), 'Anna')
})

test('teams: wrong in turn locks the whole team, wrong after a buzz the next one', () => {
  const t = crews([0, 0, 1, 1, 2])
  const [anna, ben, cem, emil, finn] = t.all as [Client, Client, Client, Client, Client]
  t.until('Anna')
  open4(t)
  ben.act('buzz')
  assert.equal(t.dora.q.buzzed, anna.id)
  t.dora.act('wrong')
  const sorted = (...c: Client[]) => c.map((x) => x.id).sort()
  assert.deepEqual([[...cem.q.lockedOut].sort(), cem.q.buzzers, t.scores(), t.teams()], [sorted(anna, ben), 'open', [-200, 0, 0, 0, 0], [-200, 0, 0]])
  for (const c of [anna, ben]) c.act('buzz')
  assert.equal(t.dora.q.buzzed, null)
  emil.act('buzz')
  t.dora.act('wrong')
  assert.deepEqual([[...cem.q.lockedOut].sort(), t.teams()], [sorted(anna, ben, cem, emil), [-200, -200, 0]])
  cem.act('buzz')
  assert.equal(t.dora.q.buzzed, null)
  // Someone who joins a locked team is locked too.
  const late = new Client(t.host, 'Gül')
  assert.equal(t.dora.game.scores.find((s) => s.id === late.id)!.team, 2)
  finn.act('buzz')
  t.dora.act('right')
  assert.deepEqual([t.dora.q.solvedBy, t.scores(), t.teams()], [finn.id, [-200, 0, 0, -200, 400], [-200, -200, 400]])
  t.dora.act('close')
  open4(t, 3)
  assert.deepEqual(t.dora.q.lockedOut, [], 'only for that question')
})

test('teams: undo and the correction change person and team together', () => {
  const t = crews([0, 0, 1])
  const [anna, ben, cem] = t.all as [Client, Client, Client]
  t.until('Anna')
  open4(t)
  t.dora.act('wrong')
  cem.act('buzz')
  t.dora.act('wrong')
  t.dora.act('undo')
  assert.deepEqual([t.dora.q.buzzed, t.dora.q.lockedOut.length, t.scores(), t.teams()], [cem.id, 2, [-200, 0, 0], [-200, 0]])
  t.dora.act('undo')
  assert.deepEqual([t.dora.q.buzzed, t.dora.q.buzzers, t.dora.q.lockedOut, t.scores(), t.teams()], [anna.id, 'closed', [], [0, 0, 0], [0, 0]])
  t.dora.act('score', { id: ben.id, delta: 100 })
  t.dora.act('score', { id: cem.id, delta: -100 })
  assert.deepEqual([t.scores(), t.teams()], [[0, 100, -100], [100, -100]])
})

test('teams: equally close colours count once for a team, and for every person', () => {
  const t = crews([0, 0, 1, 1, 1])
  const [anna, ben, cem, emil, finn] = t.all as [Client, Client, Client, Client, Client]
  t.dora.act('open', { category: 5, value: 300 })
  const target = fromHex(t.dora.c.target!)
  for (const c of [anna, ben]) c.act('lock', { value: near(target, 9) })
  for (const c of [cem, emil, finn]) c.act('lock', { value: near(target, 90) })
  assert.deepEqual([t.scores(), t.teams()], [[300, 300, 0, 0, 0], [300, 0]])
  t.dora.act('undo')
  assert.deepEqual([t.scores(), t.teams()], [[0, 0, 0, 0, 0], [0, 0]])
  t.dora.act('close')
  t.dora.act('open', { category: 5, value: 200 })
  const next = fromHex(t.dora.c.target!)
  for (const c of [anna, cem, emil]) c.act('lock', { value: near(next, 9) })
  for (const c of [ben, finn]) c.act('lock', { value: near(next, 90) })
  assert.deepEqual([t.scores(), t.teams()], [[200, 0, 200, 200, 0], [200, 200]])
})

test('teams: latecomers join the smallest team, and the points of someone who leaves stay', () => {
  const t = crews([0, 0, 1, 1, 1])
  const [anna, ben, cem] = t.all as [Client, Client, Client]
  const teamOf = (c: Client) => t.dora.game.scores.find((s) => s.id === c.id)?.team
  t.dora.act('score', { id: ben.id, delta: 100 })
  assert.equal(teamOf(new Client(t.host, 'Gül')), 0)
  t.host.receive(anna, { t: 'kick', id: ben.id })
  assert.deepEqual([t.dora.score(ben), t.teams()], [undefined, [100, 0]])
  assert.equal(teamOf(new Client(t.host, 'Hugo')), 0, 'the kicked one left a gap')
  // An undo after the kick still reaches the team.
  t.until('Cem')
  open4(t)
  t.dora.act('right')
  t.host.receive(anna, { t: 'kick', id: cem.id })
  t.dora.act('undo')
  assert.deepEqual(t.teams(), [100, 0])
  t.dora.act('skip')
  assert.notEqual(t.up(), null)
})

test('teams: the new director leaves the team, the old one joins the smallest', () => {
  const t = crews([0, 0, 1])
  const [anna, ben, cem] = t.all as [Client, Client, Client]
  t.until('Ben')
  t.dora.act('score', { id: ben.id, delta: 100 })
  t.host.drop(t.dora)
  t.host.receive(anna, { t: 'director', id: ben.id })
  assert.deepEqual([ben.game.scores.map((s) => s.id), ben.game.teamScores], [[anna.id, cem.id, t.dora.id], [100, 0]])
  assert.equal(ben.game.turnId, anna.id, 'the turn stays with the team')
  assert.equal(ben.game.scores.at(-1)!.team, 0)
})

test('teams: who is kicked or directs while answering opens the buzzers, also for the own team', () => {
  const t = crews([0, 0, 1])
  const [anna, ben] = t.all as [Client, Client]
  t.until('Ben')
  open4(t)
  t.host.receive(anna, { t: 'kick', id: ben.id })
  assert.deepEqual([t.dora.q.buzzers, t.dora.q.buzzed, t.dora.q.lockedOut], ['open', null, []])
  anna.act('buzz')
  assert.equal(t.dora.q.buzzed, anna.id)
})
