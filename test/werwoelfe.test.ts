import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { afterEach, beforeEach, mock, test } from 'node:test'
import lines from '../src/games/werwoelfe/lines.json' with { type: 'json' }
import { SPECIALS } from '../src/games/werwoelfe/rules.ts'
import type { Call, Role, Special, WerwoelfeView } from '../src/games/werwoelfe/rules.ts'
import { Host } from '../src/net/host.ts'
import { BaseClient } from './client.ts'

class Client extends BaseClient {
  get game() { return this.state.view.game as WerwoelfeView }
  get turn() { return this.game.turn }
  sees(p: Client) { return this.game.players.find((x) => x.id === p.id)! }
  pick(p: Client) { this.act('pick', { id: p.id }) }
  /** Chooses and confirms. */
  choose(...ps: Client[]) {
    for (const p of ps) this.pick(p)
    this.act('done')
  }
}

const NAMES = ['Anna', 'Ben', 'Cem', 'Dora', 'Emil', 'Finn', 'Gül', 'Hugo', 'Ina', 'Jan']

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }))
afterEach(() => mock.timers.reset())

function lobby(n: number) {
  const host = new Host('ABC234', { load: () => [], save() {} })
  const all = NAMES.slice(0, n).map((name) => new Client(host, name)) as [Client, Client, Client, Client, Client, ...Client[]]
  host.receive(all[0], { t: 'game', id: 'werwoelfe' })
  host.receive(all[0], { t: 'start' })
  return { host, all, a: all[0] }
}

/** Deals exactly these roles, in the order of the seats. The first one is the host. */
function round(...roles: Role[]) {
  const t = lobby(roles.length)
  const { a, all } = t
  const inner = (t.host as unknown as { game: { deck: { wolves: number; roles: Special[] }; players: { role: Role }[] } }).game
  inner.deck = { wolves: roles.filter((r) => r === 'werwolf').length, roles: SPECIALS.filter((r) => roles.includes(r)) }
  a.act('deal')
  inner.players.forEach((p, i) => (p.role = roles[i]!))
  // Everyone still holds the view with the shuffled cards.
  ;(t.host as unknown as { broadcast(): void }).broadcast()
  const until = (check: (v: WerwoelfeView) => boolean, what = String(check)) => {
    for (let i = 0; i < 4000; i++) {
      if (check(a.game)) return
      mock.timers.tick(250)
    }
    assert.fail(`never happened: ${what}, still ${a.game.phase} ${a.game.called}`)
  }
  const call = (c: Call) => {
    until((v) => v.called === c, `call of ${c}`)
    until(() => all.some((p) => p.turn?.kind === c), `turn of ${c}`)
  }
  const phase = (p: WerwoelfeView['phase']) => until((v) => v.phase === p, p)
  /** The vote: everyone who can votes for this one, who votes for `other`. */
  const vote = (target: Client, other: Client) => {
    until((v) => v.phase === 'day' && !!v.timer, 'talk')
    a.act('openVote')
    ballot(() => target, () => other)
  }
  const ballot = (...choices: ((p: Client) => Client)[]) => {
    until((v) => v.phase === 'vote' && !!v.timer, 'ballot')
    for (const p of all) if (p.turn) p.pick(choices.map((c) => c(p)).find((x) => p.turn!.targets.includes(x.id)) ?? p)
  }
  const alive = () => all.filter((p) => a.sees(p).alive)
  const night = () => {
    if (a.game.phase === 'deal') for (const p of all) p.act('done')
    phase('night')
  }
  return { ...t, until, call, phase, vote, ballot, alive, night }
}
const wolvesEat = (t: ReturnType<typeof round>, wolf: Client, victim: Client) => {
  t.call('werwolf')
  wolf.pick(victim)
}
const V = 'dorf' as const
const W = 'werwolf' as const

test('five to ten people, no director, and the other games still need one', () => {
  const small = lobby(4)
  assert.equal(small.a.game, null)
  const t = lobby(5)
  assert.equal(t.a.game.phase, 'setup')
  assert.equal(t.a.state.view.paused, false)
  assert.deepEqual(t.a.game.deck, { wolves: 1, roles: ['seherin', 'hexe'] })
  t.host.receive(t.a, { t: 'stop' })
  t.host.receive(t.a, { t: 'game', id: 'punktewand' })
  t.host.receive(t.a, { t: 'start' })
  assert.equal(t.a.game, null)
  assert.deepEqual(lobby(10).a.game.deck, { wolves: 2, roles: ['seherin', 'hexe', 'heiler', 'amor', 'jaeger', 'goethe', 'flugzeug'] })
})

test('only the host changes the deck, and it always fits', () => {
  const { all: [a, b, c], host } = lobby(6)
  const deck = () => a.game.deck
  b.act('wolves', { delta: 1 })
  b.act('role', { id: 'jaeger' })
  b.act('deal')
  assert.deepEqual([deck().wolves, deck().roles.length, a.game.phase], [1, 2, 'setup'])
  a.act('wolves', { delta: 1 })
  a.act('wolves', { delta: 1 }) // three of six would be too many
  assert.equal(deck().wolves, 2)
  a.act('role', { id: 'jaeger' })
  a.act('role', { id: 'goethe' })
  a.act('role', { id: 'depp' }) // no card left
  assert.deepEqual(deck().roles, ['seherin', 'hexe', 'jaeger', 'goethe'])
  for (const bad of [{ delta: 2 }, { delta: '1' }, {}]) a.act('wolves', bad)
  for (const id of ['werwolf', 'dorf', 'x', null, 3]) a.act('role', { id })
  assert.equal(deck().wolves + deck().roles.length, 6)
  host.drop(c)
  assert.equal(a.game.fits, false)
  a.act('deal')
  assert.equal(a.game.phase, 'setup')
  a.act('role', { id: 'goethe' })
  assert.equal(a.game.fits, true)
  a.act('deal')
  assert.equal(a.game.phase, 'deal')
  assert.equal(a.game.players.length, 5)
})

test('the first night starts when all have seen their card, or by itself', () => {
  const t = round(W, V, V, V, V)
  mock.timers.tick(20_000)
  assert.equal(t.a.game.phase, 'deal')
  for (const p of t.all) p.act('done')
  mock.timers.tick(0)
  assert.equal(t.a.game.phase, 'night')
  const slow = round(W, V, V, V, V)
  mock.timers.tick(45_000)
  assert.equal(slow.a.game.phase, 'night')
})

test('the wolves kill only together, never each other, and nobody else notices', () => {
  const t = round(W, W, V, V, V, V)
  const [w, x, v, u] = t.all
  t.night()
  t.call('werwolf')
  assert.deepEqual(w.turn!.pack, [{ id: x.id, pick: null }])
  assert.equal(w.sees(x).role, W)
  w.pick(x)
  w.pick(w)
  assert.deepEqual(w.turn!.picks, [])
  w.pick(v)
  assert.equal(x.turn!.pack[0]!.pick, v.id)
  x.pick(u)
  assert.equal(v.turn, null)
  assert.equal(v.game.timer, null)
  t.phase('morning')
  t.phase('day')
  assert.equal(t.alive().length, 6)
  t.vote(t.all[5]!, u)
  t.call('werwolf')
  w.pick(v)
  x.pick(v)
  t.phase('day')
  assert.equal(w.sees(v).alive, false)
})

test('an early decision ends the step, but not before 8 seconds', () => {
  const t = round(W, V, V, V, V)
  t.night()
  wolvesEat(t, t.a, t.all[1])
  mock.timers.tick(7_000)
  assert.ok(t.a.turn)
  mock.timers.tick(1_100)
  assert.equal(t.a.turn, null)
  assert.equal(t.a.game.called, 'werwolf')
})

test('Seherin learns good or evil and keeps it, others do not get it', () => {
  const t = round(W, 'seherin', V, V, V)
  const [w, s] = t.all
  t.night()
  t.call('seherin')
  s.act('done') // nobody chosen yet
  assert.equal(s.turn!.done, false)
  s.choose(w)
  s.pick(t.all[2])
  assert.deepEqual(s.game.me!.seen, [{ id: w.id, evil: true }])
  assert.deepEqual(w.game.me!.seen, [])
  t.vote(t.all[2], w)
  t.call('seherin')
  s.choose(t.all[3])
  assert.deepEqual(s.game.me!.seen.map((x) => x.evil), [true, false])
})

test('Hexe heals herself and poisons in the same night, each only once', () => {
  const t = round(W, 'hexe', V, V, V, V, V)
  const [w, h, v, u] = t.all
  t.night()
  wolvesEat(t, w, h)
  t.call('hexe')
  assert.deepEqual(h.turn!.hexe, { victim: h.id, canHeal: true, heal: false, canPoison: true })
  h.act('heal')
  h.choose(v)
  t.phase('day')
  assert.deepEqual([h, v].map((p) => w.sees(p).alive), [true, false])
  t.vote(u, w)
  // Without potions nobody is awake, but she is still called.
  t.until((x) => x.called === 'hexe')
  const start = Date.now()
  t.until(() => { assert.equal(h.turn, null); return t.a.game.called !== 'hexe' })
  assert.ok(Date.now() - start > 8_000)
})

test('Hexe who keeps the healing potion still sees the next victim, without it she does not', () => {
  const t = round(W, 'hexe', V, V, V, V, V)
  const [w, h, v, u, x, y] = t.all
  t.night()
  wolvesEat(t, w, v)
  t.call('hexe')
  h.act('heal')
  h.act('done')
  t.vote(u, w)
  wolvesEat(t, w, x!)
  t.call('hexe')
  assert.deepEqual(h.turn!.hexe, { victim: null, canHeal: false, heal: false, canPoison: true })
  h.act('heal')
  assert.equal(h.turn!.hexe!.heal, false)
  h.act('done')
  t.phase('day')
  assert.deepEqual([v, x!, y!].map((p) => w.sees(p).alive), [true, false, true])
})

test('what nobody confirmed does not count', () => {
  const t = round(W, 'hexe', V, V, V)
  const [w, h, v, u] = t.all
  t.night()
  wolvesEat(t, w, v)
  t.call('hexe')
  h.act('heal')
  h.pick(u)
  t.phase('day')
  assert.deepEqual([v, u].map((p) => w.sees(p).alive), [false, true])
})

test('Heiler protects, not the same one twice, and healing on top wastes a potion', () => {
  const t = round(W, 'heiler', 'hexe', V, V, V, V)
  const [w, d, h, v, u] = t.all
  t.night()
  t.call('heiler')
  d.choose(v)
  wolvesEat(t, w, v)
  t.call('hexe')
  h.act('heal')
  h.act('done')
  t.phase('day')
  assert.equal(t.alive().length, 7)
  t.vote(u, w)
  t.call('heiler')
  assert.ok(!d.turn!.targets.includes(v.id))
  d.choose(v)
  assert.equal(d.turn!.done, false)
  d.pick(d)
  assert.deepEqual(d.turn!.picks, [d.id])
  d.act('done')
  wolvesEat(t, w, d)
  t.phase('day')
  assert.ok(w.sees(d).alive)
  t.vote(h, w)
  t.call('heiler')
  assert.ok(d.turn!.targets.includes(v.id))
})

test('a couple dies together and cannot vote against each other', () => {
  const t = round(W, 'amor', V, V, V, V, V)
  const [w, m, v, u] = t.all
  t.night()
  t.call('amor')
  m.pick(v)
  m.act('done')
  assert.equal(m.turn!.done, false)
  m.choose(u)
  t.call('paar')
  assert.equal(v.game.me!.lover, u.id)
  assert.equal(m.game.me!.lover, null)
  assert.equal(w.turn, null)
  t.until((x) => x.phase === 'day' && !!x.timer)
  t.a.act('openVote')
  t.until((x) => x.phase === 'vote' && !!x.timer)
  assert.ok(!v.turn!.targets.includes(u.id))
  t.ballot(() => t.all[4], () => w)
  wolvesEat(t, w, v)
  t.phase('day')
  assert.deepEqual(t.a.game.dead.toSorted(), [v.id, u.id].toSorted())
  assert.equal(t.alive().length, 4)
})

test('Amor who does nothing makes a random couple', () => {
  const t = round(W, 'amor', V, V, V)
  t.night()
  t.call('paar')
  assert.equal(t.all.filter((p) => p.game.me!.lover).length, 2)
})

test('wolf and villager as the last two win as a couple, wolf and stranger do not', () => {
  for (const love of [true, false]) {
    const t = round(W, 'amor', V, V, V)
    const [w, m, v, u, x] = t.all
    t.night()
    t.call('amor')
    m.choose(w, love ? v : m)
    if (!love) { // the couple is wolf and Amor, and Amor dies: so does the wolf
      wolvesEat(t, w, m)
      t.phase('over')
      assert.equal(w.game.winner, 'dorf')
      continue
    }
    wolvesEat(t, w, m)
    t.vote(u, w)
    wolvesEat(t, w, x)
    t.phase('over')
    assert.equal(w.game.winner, 'paar')
  }
})

test('the wolves win when two are left, the village when no wolf is', () => {
  const t = round(W, V, V, V, V)
  const [w, v, u, x, y] = t.all
  t.night()
  wolvesEat(t, w, v)
  t.vote(u, w)
  wolvesEat(t, w, x)
  t.phase('over')
  assert.equal(t.a.game.winner, 'wolf')
  assert.ok(y.game.players.every((p) => p.role))
  assert.ok(y.game.log!.some((e) => e.what === 'werwolf' && e.ids[0] === v.id))
  y.act('again')
  assert.equal(y.game.phase, 'over')
  t.a.act('again')
  assert.equal(y.game.phase, 'setup')
  assert.equal(y.game.me, null)
  const d = round(W, V, V, V, V)
  d.night()
  d.vote(d.a, d.all[1])
  d.phase('over')
  assert.equal(d.a.game.winner, 'dorf')
})

test('nobody wins when the last ones die together', () => {
  const t = round(W, 'jaeger', V, V, V)
  const [w, j, v, u, x] = t.all
  t.night()
  wolvesEat(t, w, v)
  t.vote(u, w)
  wolvesEat(t, w, j)
  t.phase('shot')
  t.until(() => !!j.turn)
  j.choose(w)
  t.phase('over')
  assert.equal(w.game.winner, 'dorf')
  assert.ok(w.sees(x).alive)
  // Hunter and wolf alone: one shot, nobody left.
  const e = round(W, 'jaeger', V, V, V)
  const inner = (e.host as unknown as { game: { players: { alive: boolean }[] } }).game
  e.night()
  for (const i of [2, 3, 4]) inner.players[i]!.alive = false
  wolvesEat(e, e.a, e.all[1])
  e.until(() => !!e.all[1].turn)
  e.all[1].choose(e.a)
  e.phase('over')
  assert.equal(e.a.game.winner, 'niemand')
})

test('Jäger shoots in the morning and at the stake, sees no cards before, but not when poisoned', () => {
  const t = round(W, 'jaeger', 'hexe', V, V, V, V)
  const [w, j, h, v] = t.all
  t.night()
  wolvesEat(t, w, j)
  t.until((x) => x.dead.length === 1)
  assert.equal(j.game.log, null)
  assert.ok(j.game.players.every((p) => !p.role))
  t.until(() => !!j.turn)
  assert.deepEqual([v.game.shot!.role, v.turn], ['jaeger', null])
  j.act('done')
  assert.equal(j.turn!.done, false)
  j.choose(v)
  t.phase('day')
  assert.equal(w.sees(v).alive, false)
  assert.ok(j.game.log)

  const p = round(W, 'jaeger', 'hexe', V, V, V, V)
  p.night()
  p.call('hexe')
  p.all[2].choose(p.all[1])
  p.until((x) => { assert.notEqual(x.phase, 'shot'); return x.phase === 'day' })

  const s = round(W, 'jaeger', V, V, V, V)
  s.night()
  s.vote(s.all[1], s.a)
  s.until(() => !!s.all[1].turn)
  mock.timers.tick(21_000)
  assert.equal(s.a.game.dead.length, 0)
  s.phase('night')
  assert.equal(s.alive().length, 5)
  assert.ok(h)
})

test('Jäger in love follows into death and still shoots', () => {
  const t = round(W, 'jaeger', 'amor', V, V, V, V)
  const [w, j, m, v, u] = t.all
  t.night()
  t.call('amor')
  m.choose(j, v)
  wolvesEat(t, w, v)
  t.until(() => !!j.turn)
  j.choose(u)
  t.phase('day')
  assert.deepEqual([j, v, u].map((p) => w.sees(p).alive), [false, false, false])
})

test('Flugzeugträger killed by wolves hits only wolves', () => {
  const t = round(W, W, 'flugzeug', V, V, V, V)
  const [w, x, f, v] = t.all
  t.night()
  t.call('werwolf')
  w.pick(f)
  x.pick(f)
  t.until(() => !!f.turn)
  f.pick(v)
  f.pick(w)
  f.pick(x) // the oldest choice gives way
  assert.deepEqual(f.turn!.picks, [w.id, x.id])
  f.pick(x)
  f.choose(v)
  t.phase('day')
  assert.deepEqual([w, x, v].map((p) => v.sees(p).alive), [false, true, true])
})

test('Flugzeugträger at the stake takes half of the rest, three at most', () => {
  for (const [n, deaths] of [[10, 3], [7, 3], [6, 2], [5, 2]] as const) {
    const t = round(W, 'flugzeug', ...Array(n - 2).fill(V))
    t.night()
    t.vote(t.all[1], t.a)
    t.until((v) => v.phase === 'result' && v.dead.length > 0)
    assert.equal(t.a.game.dead.length, 1 + deaths, `${n} people`)
    assert.equal(t.a.sees(t.all[1]).role, 'flugzeug')
  }
})

test('Der Alte survives one attack, and his death by the village costs all powers', () => {
  const t = round(W, 'alte', 'seherin', 'hexe', V, V, V)
  const [w, o, s, h, v] = t.all
  t.night()
  wolvesEat(t, w, o)
  t.phase('day')
  assert.ok(w.sees(o).alive)
  t.vote(o, w)
  t.phase('night')
  assert.equal(w.sees(o).alive, false)
  assert.deepEqual([s, h, v, w].map((p) => p.game.me!.powerless), [true, true, false, false])
  t.until((x) => { assert.equal(s.turn ?? h.turn, null); return x.phase === 'day' })

  const u = round(W, 'alte', V, V, V, V, V)
  u.night()
  wolvesEat(u, u.a, u.all[1])
  u.vote(u.all[2], u.a)
  wolvesEat(u, u.a, u.all[1])
  u.phase('day')
  assert.equal(u.a.sees(u.all[1]).alive, false)
  assert.ok(!u.all[3].game.me!.powerless)
})

test('a healed attack does not cost Der Alte his second life', () => {
  const t = round(W, 'alte', 'hexe', V, V, V)
  const [w, o, h] = t.all
  t.night()
  wolvesEat(t, w, o)
  t.call('hexe')
  h.act('heal')
  h.act('done')
  t.vote(t.all[3], w)
  wolvesEat(t, w, o)
  t.phase('day')
  assert.ok(w.sees(o).alive)
})

test('Dorfdepp is pardoned once and loses his vote', () => {
  const t = round(W, 'depp', V, V, V, V)
  const [w, d, v] = t.all
  t.night()
  t.vote(d, w)
  t.phase('night')
  assert.deepEqual({ alive: v.sees(d).alive, role: v.sees(d).role, voteless: v.sees(d).voteless }, { alive: true, role: 'depp', voteless: true })
  t.until((x) => x.phase === 'day' && !!x.timer)
  w.act('openVote')
  t.until((x) => x.phase === 'vote' && !!x.timer)
  assert.equal(d.turn, null)
  assert.ok(!v.turn!.targets.includes(d.id))
})

test('Goethe: only the bewitched player knows', () => {
  const t = round(W, 'goethe', V, V, V)
  const [w, g, v] = t.all
  t.night()
  t.call('goethe')
  g.choose(v)
  assert.equal(v.game.me!.rhyme, false)
  t.phase('day')
  assert.deepEqual(t.all.map((p) => p.game.me!.rhyme), [false, false, true, false, false])
  assert.ok(w)
})

test('a tie leads to one runoff, a second tie or no votes to nothing', () => {
  const t = round(W, V, V, V, V, V)
  const [a, b, c, d, e, f] = t.all as [Client, Client, Client, Client, Client, Client]
  t.night()
  t.until((x) => x.phase === 'day' && !!x.timer)
  a.act('openVote')
  t.ballot((p) => ([a, c, d].includes(p) ? b : a))
  t.until((x) => x.phase === 'vote' && x.tied !== null && !!x.timer)
  assert.deepEqual(a.game.tied, [a.id, b.id])
  assert.deepEqual(c.turn!.targets, [a.id, b.id])
  c.pick(d)
  assert.deepEqual(c.turn!.picks, [])
  t.ballot((p) => ([a, c, d].includes(p) ? b : a))
  t.phase('result')
  assert.equal(a.game.line!.id, 'wieder-gleich')
  t.phase('night')
  assert.equal(t.alive().length, 6)
  t.until((x) => x.phase === 'vote' && !!x.timer)
  assert.ok(e.game.players.every((p) => !p.done) && f)
  t.phase('result')
  assert.equal(a.game.line!.id, 'keine-wahl')
  t.phase('night')
  assert.equal(t.alive().length, 6)
})

test('votes are secret, can be changed and close early', () => {
  const t = round(W, V, V, V, V)
  const [a, b, c, d, e] = t.all
  t.night()
  t.until((x) => x.phase === 'day' && !!x.timer)
  b.act('openVote')
  b.act('extend')
  assert.equal(a.game.timer!.total, 240_000)
  a.act('extend')
  assert.equal(a.game.timer!.total, 300_000)
  a.act('openVote')
  t.until((x) => x.phase === 'vote' && !!x.timer)
  b.pick(b)
  b.pick(c)
  b.pick(d)
  assert.deepEqual(b.turn!.picks, [d.id])
  assert.equal(a.sees(b).done, true)
  assert.ok(!JSON.stringify(a.game.turn!.picks).includes(d.id))
  assert.ok(a.game.players.every((p) => p.votes === null))
  for (const p of [a, c, e]) p.pick(b)
  mock.timers.tick(0)
  assert.equal(a.game.phase, 'vote')
  d.pick(b)
  mock.timers.tick(0)
  assert.equal(a.game.phase, 'result')
  assert.deepEqual(t.all.map((p) => a.sees(p).votes), [0, 4, 0, 1, 0])
  assert.equal(a.game.loser, b.id)
  assert.ok(a.sees(b).alive, 'last words first')
})

test('offline people miss their turn, and the pack goes on without them', () => {
  const t = round(W, W, 'seherin', V, V, V, V)
  const [w, x, s, v] = t.all
  t.night()
  t.call('werwolf')
  w.pick(v)
  mock.timers.tick(10_000)
  assert.ok(w.turn)
  t.host.drop(x)
  mock.timers.tick(0)
  assert.equal(w.turn, null)
  t.host.drop(s)
  t.phase('day')
  assert.equal(w.sees(v).alive, false)
  t.until((y) => y.phase === 'day' && !!y.timer)
  w.act('openVote')
  t.until((y) => y.phase === 'vote' && !!y.timer)
  for (const p of t.all) if (p !== x && p !== s) p.pick(p === w ? s : w)
  mock.timers.tick(0)
  assert.equal(w.game.phase, 'result')
})

test('a kicked player is out without a role, a shot or grief', () => {
  const t = round(W, W, 'jaeger', 'amor', V, V, V, V)
  const [w, x, j, m, v] = t.all
  const kick = (p: Client) => t.host.receive(w, { t: 'kick', id: p.id })
  const id = j.id
  t.night()
  t.call('amor')
  m.choose(j, v)
  t.call('werwolf')
  w.pick(j)
  kick(j)
  assert.deepEqual(w.turn!.picks, [])
  const gone = w.game.players.find((p) => p.id === id)!
  assert.deepEqual([gone.alive, gone.role], [false, null])
  t.phase('day')
  assert.ok(w.sees(v).alive)
  t.until((y) => y.phase === 'vote' && !!y.timer)
  m.pick(x)
  kick(x)
  assert.deepEqual(m.turn!.picks, [])
  assert.equal(w.game.phase, 'vote')
})

test('kicking the last wolf ends the day at once', () => {
  const t = round(V, W, V, V, V)
  t.night()
  t.until((x) => x.phase === 'day')
  t.host.receive(t.a, { t: 'kick', id: t.all[1].id })
  assert.equal(t.a.game.winner, 'dorf')
})

test('a pause stops every clock and every decision', () => {
  const t = round(W, V, V, V, V)
  const [w, v] = t.all
  t.night()
  t.call('werwolf')
  v.act('pause')
  assert.equal(w.game.paused, false)
  const { left } = w.game.timer!
  w.act('pause')
  mock.timers.tick(600_000)
  assert.equal(w.game.phase, 'night')
  w.pick(v)
  assert.deepEqual(w.turn!.picks, [])
  w.act('pause')
  assert.ok(Math.abs(w.game.timer!.left - left) < 5)
  w.pick(v)
  t.phase('day')
  assert.equal(w.sees(v).alive, false)
})

test('nothing goes on after the host stopped the game', () => {
  const t = round(W, V, V, V, V)
  t.host.receive(t.a, { t: 'stop' })
  const n = t.a.got.length
  mock.timers.tick(600_000)
  assert.equal(t.a.got.length, n)
})

test('nonsense and actions out of turn change nothing', () => {
  const t = round(W, 'seherin', 'hexe', V, V)
  t.night()
  t.call('werwolf')
  const before = JSON.stringify(t.all.map((p) => ({ ...p.game, line: null, timer: null })))
  for (const p of t.all) {
    for (const raw of [null, 7, 'pick', [], {}, { a: 'pick' }, { a: 'pick', id: {} }, { a: 'pick', id: 'x' }, { a: 'heal' }, { a: 'done' }, { a: 'deal' }, { a: 'again' }, { a: 'openVote' }, { a: 'extend' }, { a: 'role', id: 'hexe' }]) {
      t.host.receive(p, { t: 'act', action: raw })
    }
    if (p !== t.a) p.pick(t.a)
  }
  assert.equal(JSON.stringify(t.all.map((p) => ({ ...p.game, line: null, timer: null }))), before)
})

test('someone who joins in the middle only watches', () => {
  const t = round(W, V, V, V, V)
  t.night()
  const late = new Client(t.host, 'Spät')
  assert.deepEqual([late.game.me, late.game.turn, late.game.log], [null, null, null])
  assert.ok(late.game.players.every((p) => p.role === null))
})

/** What a player with no turn sees while a role is called must not depend on whether it is there. */
test('a dead or powerless role is called exactly like a living one', () => {
  const seen = (dead: boolean) => {
    const t = round(W, 'seherin', V, V, V, V, V)
    const inner = (t.host as unknown as { game: { players: { alive: boolean }[]; powerless: boolean } }).game
    t.night()
    inner.powerless = dead
    t.until((v) => v.called === 'seherin')
    mock.timers.tick(7_500)
    const { line, me, players, ...open } = t.all[2].game
    assert.ok(line && me && players)
    return open
  }
  assert.deepEqual(seen(true), seen(false))
})

test('random games: every view holds only what this player may know', () => {
  const pickOne = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]!
  const winners = new Map<string, number>()
  for (let g = 0; g < 60; g++) {
    const n = 5 + (g % 6)
    const wolves = n > 6 ? 1 + (g % 3) : 1 + (g % 2)
    const cards = SPECIALS.toSorted(() => Math.random() - 0.5).slice(0, n - wolves)
    const roles = [...Array(wolves).fill(W), ...cards, ...Array(n - wolves - cards.length).fill(V)].toSorted(() => Math.random() - 0.5) as Role[]
    const t = round(...roles)
    const role = new Map(t.all.map((p, i) => [p.id, roles[i]!]))
    for (let i = 0; t.a.game.phase !== 'over'; i++) {
      assert.ok(i < 20_000, 'the game never ends')
      const shooting = t.a.game.shot?.id
      const open = JSON.stringify({ ...t.a.game, me: 0, turn: 0, timer: 0, log: 0, players: 0 }).replace(/"age":\d+/, '')
      for (const p of t.all) {
        const v = p.game
        const mine = role.get(p.id)!
        const ghost = !v.players.find((x) => x.id === p.id)!.alive
        // Someone who died in this very moment may still have a shot.
        if (v.log) assert.ok(ghost && shooting !== p.id)
        assert.equal(JSON.stringify({ ...v, me: 0, turn: 0, timer: 0, log: 0, players: 0 }).replace(/"age":\d+/, ''), open)
        for (const x of v.players) {
          if (!x.role || v.log) continue
          const shown = x.id === shooting || ['jaeger', 'flugzeug', 'depp'].includes(x.role)
          assert.ok(shown || (mine === W && x.role === W), `${mine} sees ${x.role}`)
        }
        assert.equal(v.me!.role, mine)
        if (mine !== 'seherin') assert.equal(v.me!.seen.length, 0)
        if (v.turn && v.phase === 'night' && v.turn.kind !== 'paar') assert.equal(v.turn.kind, mine)
        if (v.phase === 'night' && !v.turn) assert.equal(v.timer, null)
        if (v.turn?.hexe) assert.equal(mine, 'hexe')
        if (v.turn?.pack.length) assert.equal(mine, W)
        if (v.phase !== 'result' && v.phase !== 'last') assert.ok(v.players.every((x) => x.votes === null))
      }
      const actor = pickOne(t.all)
      if (actor.turn) {
        if (actor.turn.targets.length) actor.act('pick', { id: pickOne(actor.turn.targets) })
        if (Math.random() < 0.2) actor.act('heal')
        if (Math.random() < 0.6) actor.act('done')
      }
      if (t.a.game.phase === 'day') t.a.act('openVote')
      mock.timers.tick(700)
    }
    winners.set(t.a.game.winner!, (winners.get(t.a.game.winner!) ?? 0) + 1)
    t.host.end()
  }
  assert.ok(winners.has('dorf') && winners.has('wolf'), JSON.stringify([...winners]))
})

test('every line the rules speak exists, and every recording fits its line', () => {
  const ids = lines.map((l) => l.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(lines.reduce((n, l) => n + l.text.length, 0) <= 5000)
  const source = readFileSync(new URL('../src/games/werwoelfe/rules.ts', import.meta.url), 'utf8')
  const spoken = [...source.matchAll(/(?:say|speak)\(([^\n]*)/g)].flatMap(([, rest]) => [...rest!.replace(/`[^`]*`/g, '').matchAll(/'([a-z][a-z0-9-]+)'/g)].map((m) => m[1]!))
  const calls = ['amor', 'paar', 'heiler', 'werwolf', 'hexe', 'seherin', 'goethe'].flatMap((c) => [`${c}-wach`, `${c}-schlaf`])
  const endings = ['dorf', 'wolf', 'paar', 'niemand'].map((w) => `sieg-${w}`)
  const known = [...spoken, ...calls, ...endings, 'tote-0', 'tote-1', 'tote-2', 'tote-viele']
  for (const key of known) assert.ok(ids.some((id) => id === key || id.startsWith(`${key}.`)), key)
  for (const id of ids) assert.ok(known.includes(id.replace(/\.\d$/, '')) || id.endsWith('-erste'), `${id} is never spoken`)

  const folder = new URL('../src/games/werwoelfe/voice/', import.meta.url)
  assert.deepEqual(readdirSync(folder).sort(), ids.map((id) => `${id}.mp3`).sort())
  // The files have a constant 96 kbit/s, which is 12 bytes per ms.
  for (const l of lines) assert.ok(Math.abs(statSync(new URL(`${l.id}.mp3`, folder)).size / 12 - l.ms) < 100, `${l.id} does not last ${l.ms} ms`)
})
