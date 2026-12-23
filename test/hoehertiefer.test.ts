import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { categories, HoeherTiefer } from '../src/games/hoehertiefer/rules.ts'
import type { HoeherTieferView, Pick } from '../src/games/hoehertiefer/rules.ts'
import { Host } from '../src/net/host.ts'
import { BaseClient, dice, NAMES, RUBBISH } from './client.ts'

class Client extends BaseClient {
  get game() { return this.state.view.game as HoeherTieferView }
  get me() { return this.game.players.find((p) => p.id === this.id)! }
  score(p: Client) { return this.game.players.find((x) => x.id === p.id)?.score }
}
/** Names like Berlin stand in several categories. */
const valueOf = (v: { category: { name: string } | null }, name: string) => categories.find((c) => c.name === v.category!.name)!.items.find((i) => i.name === name)!.value

let random: () => number
beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  random = dice(1)
  mock.method(Math, 'random', () => random())
})
afterEach(() => { mock.timers.reset(); mock.restoreAll() })

function lobby(n: number) {
  const host = new Host('ABC234', { load: () => [], save() {} })
  const all = NAMES.slice(0, n).map((name) => new Client(host, name))
  const a = all[0]!
  host.receive(a, { t: 'game', id: 'hoehertiefer' })
  host.receive(a, { t: 'start' })
  const inner = (host as unknown as { game: { store: Record<string, string> } }).game
  /** The right pick for this round, worked out from the content like a cheater would. */
  const answer = (): Pick => (valueOf(a.game, a.game.right!.name) > a.game.left!.value ? 1 : -1)
  const pick = (p: Client, right: boolean) => p.act('pick', { delta: right ? answer() : -answer() })
  /** Leaves just this category. */
  const only = (id: string) => { for (const c of categories) if (a.game.chosen.includes(c.id) !== (c.id === id)) a.act('category', { id: c.id }) }
  return { host, all, a, inner, answer, pick, only }
}
/** Teams by the seats: '0011' puts the first two into the first team. */
function teams(plan: string) {
  const t = lobby(plan.length)
  t.a.act('mode', { id: 'teams' })
  t.a.act('teams', { value: Math.max(2, ...[...plan].map((c) => +c + 1)) })
  t.all.forEach((p, i) => p.act('team', { id: p.id, value: +plan[i]! }))
  t.a.act('begin')
  assert.equal(t.a.game.phase, 'pick')
  return t
}

test('solo is the only mode for one person, and is not offered to more', () => {
  const one = lobby(1)
  assert.deepEqual([one.a.game.modes, one.a.game.mode], [['solo'], 'solo'])
  one.a.act('mode', { id: 'teams' })
  assert.equal(one.a.game.mode, 'solo')
  const b = new Client(one.host, 'Ben')
  assert.deepEqual([b.game.modes, b.game.mode], [['alle', 'teams'], 'alle'])
  one.a.act('mode', { id: 'solo' })
  assert.equal(b.game.mode, 'alle')
})

test('only the host changes the settings, and everyone sees them', () => {
  const { a, all } = lobby(3)
  const b = all[1]!
  const [first] = categories
  for (const p of [b, a]) {
    p.act('rounds', { value: 20 })
    p.act('category', { id: first!.id })
    if (p === b) assert.deepEqual([a.game.rounds, a.game.chosen.length], [10, categories.length])
  }
  assert.deepEqual([b.game.rounds, b.game.chosen], [20, categories.slice(1).map((c) => c.id)])
  a.act('rounds', { value: 11 })
  assert.equal(b.game.rounds, 20)
  for (const c of categories.slice(1)) a.act('category', { id: c.id })
  assert.equal(b.game.fits, false)
  a.act('begin')
  assert.equal(b.game.phase, 'setup')
  a.act('all')
  assert.equal(b.game.chosen.length, categories.length)
  b.act('begin')
  assert.equal(b.game.phase, 'setup')
  a.act('begin')
  assert.equal(b.game.phase, 'pick')
})

test('solo: no clock, the first mistake ends it, and the best streak stays on this PC', () => {
  const { a, pick, inner, only } = lobby(1)
  only(categories[1]!.id)
  a.act('begin')
  assert.equal(a.game.timer, null)
  mock.timers.tick(3_600_000)
  assert.equal(a.game.phase, 'pick')
  for (let n = 1; n <= 40; n++) {
    pick(a, true)
    assert.deepEqual([a.game.phase, a.me.score, a.game.best, a.game.record], ['reveal', n, n, true])
    a.act('next')
  }
  pick(a, false)
  assert.deepEqual([a.game.phase, a.game.answer !== a.me.pick], ['reveal', true])
  a.act('next')
  assert.deepEqual([a.game.phase, a.me.score, a.game.best], ['over', 40, 40])
  assert.deepEqual(JSON.parse(inner.store.hoehertiefer!), { [categories[1]!.id]: 40 })
  a.act('again')
  assert.deepEqual([a.game.phase, a.game.best, a.game.chosen], ['setup', 40, [categories[1]!.id]])
  // Another selection has a record of its own.
  a.act('all')
  assert.equal(a.game.best, 0)
  a.act('begin')
  pick(a, false)
  mock.timers.tick(6_000)
  assert.deepEqual([a.game.phase, a.game.best, a.game.record], ['over', 0, false])
})

test('a broken or missing record on this PC does not stop the game', () => {
  const seats = { directorId: null, hostId: 'x', ids: ['x'], online: ['x'] }
  for (const saved of ['', '{', 'null', '[]', '7', '{"other":9}']) {
    const g = new HoeherTiefer(seats, () => {}, { hoehertiefer: saved })
    assert.equal(g.view('x', seats).best, 0, saved)
  }
})

test('everyone for themselves: secret picks, a point for each right one, and 15 seconds', () => {
  const { a, all, pick, answer } = lobby(3)
  const [, b, c] = all as [Client, Client, Client]
  a.act('begin')
  assert.deepEqual(a.game.timer, { total: 15_000, left: 15_000, running: true })
  const right = answer()
  pick(a, true)
  assert.deepEqual([a.me.pick, b.game.players[0]!.pick, b.game.players[0]!.picked], [right, null, true])
  a.act('pick', { delta: -right })
  a.act('pick', { delta: right })
  assert.equal(a.me.pick, right, 'the pick can change while the round is open')
  pick(b, false)
  mock.timers.tick(14_999)
  assert.equal(a.game.phase, 'pick')
  mock.timers.tick(1)
  assert.equal(a.game.phase, 'reveal')
  assert.deepEqual(c.game.players.map((p) => [p.pick, p.score]), [[right, 1], [-right, 0], [null, 0]])
  c.act('pick', { delta: right })
  assert.equal(a.score(c), 0, 'too late')
  mock.timers.tick(6_000)
  assert.deepEqual([a.game.phase, a.game.round], ['pick', 2])
})

test('the round closes once everyone who is online has picked', () => {
  const { a, all, pick, host } = lobby(3)
  const [, b, c] = all as [Client, Client, Client]
  a.act('begin')
  pick(a, true)
  pick(b, true)
  assert.equal(a.game.phase, 'pick')
  host.drop(c)
  assert.equal(a.game.phase, 'reveal')
  assert.equal(a.score(c), 0)
  // Back again with the same points, and the game goes on with all three.
  const back = new Client(host, 'Cem')
  a.act('next')
  pick(a, true)
  pick(b, true)
  assert.equal(a.game.phase, 'pick')
  pick(back, true)
  assert.deepEqual([a.game.phase, a.score(back)], ['reveal', 1])
})

test('after the last round it is over, and another one keeps the settings', () => {
  const { a, all, pick } = lobby(2)
  const b = all[1]!
  a.act('begin')
  const seen: string[] = []
  const blocks: string[] = []
  for (let n = 1; n <= 10; n++) {
    assert.equal(a.game.round, n)
    const { left, right, category } = a.game
    blocks.push(category!.name)
    if (n % 5 !== 1) assert.equal(left!.name, seen.at(-1), 'the right card moves to the left')
    else seen.push(left!.name)
    seen.push(right!.name)
    const [x, y] = [left!.value, valueOf(a.game, right!.name)]
    assert.ok(Math.abs(x - y) >= 0.05 * Math.max(x, y))
    assert.ok(categories.find((k) => k.name === category!.name)!.items.some((i) => i.name === right!.name))
    pick(a, true)
    pick(b, n % 2 === 0)
    a.act('next')
  }
  assert.equal(new Set(seen).size, 12, 'nothing appears twice')
  assert.equal(new Set(blocks.slice(0, 5)).size, 1)
  assert.equal(new Set(blocks.slice(5)).size, 1)
  assert.notEqual(blocks[0], blocks[5])
  assert.equal(a.game.phase, 'over')
  assert.deepEqual([a.score(a), a.score(b)], [10, 5])
  b.act('again')
  assert.equal(a.game.phase, 'over')
  a.act('again')
  assert.deepEqual([a.game.phase, a.game.rounds, a.game.players.length], ['setup', 10, 0])
})

test('no item comes back before its category is used up', () => {
  for (let seed = 0; seed < 40; seed++) {
    random = dice(seed)
    const { a, pick, only } = lobby(1)
    only(categories[1]!.id)
    a.act('begin')
    const names = [a.game.left!.name]
    for (let n = 0; n < 60; n++) {
      names.push(a.game.right!.name)
      assert.notEqual(names.at(-1), names.at(-2))
      pick(a, true)
      a.act('next')
    }
    // The 5 percent can leave a last item over that fits nothing, never more than a few.
    const again = names.findIndex((x, i) => names.indexOf(x) < i)
    assert.ok(again >= categories[1]!.items.length - 3, `seed ${seed}: ${names[again]} after ${again}`)
  }
})

test('teams: the majority counts, only the own team sees the picks', () => {
  const { a, all, pick, answer } = teams('000111')
  const [, b, c, d, e, f] = all as [Client, Client, Client, Client, Client, Client]
  const right = answer()
  pick(a, true)
  pick(d, true)
  const of = (p: Client, q: Client) => p.game.players.find((x) => x.id === q.id)!.pick
  assert.deepEqual([of(b, a), of(d, a), of(a, d), of(e, d)], [right, null, null, right])
  pick(b, true)
  pick(c, false)
  pick(e, false)
  pick(f, false)
  assert.equal(a.game.phase, 'reveal')
  assert.deepEqual(a.game.scores, [{ score: 1, pick: right }, { score: 0, pick: -right }])
  assert.equal(of(a, d), right)
})

test('teams: in a tie the speaker decides, and the role moves on every round', () => {
  const { a, all, pick } = teams('0011')
  const [, b, c, d] = all as [Client, Client, Client, Client]
  const speakers = () => a.game.players.filter((p) => p.speaker).map((p) => p.id)
  assert.deepEqual(speakers(), [a.id, c.id])
  pick(a, true)
  pick(b, false)
  pick(c, false)
  pick(d, true)
  assert.deepEqual(a.game.scores.map((s) => s.score), [1, 0])
  a.act('next')
  assert.deepEqual(speakers(), [b.id, d.id])
  pick(a, true)
  pick(b, false)
  pick(c, false)
  pick(d, true)
  assert.deepEqual(a.game.scores.map((s) => s.score), [1, 1])
  a.act('next')
  assert.deepEqual(speakers(), [a.id, c.id])
})

test('teams: a tie without the speaker, or no pick at all, gives nothing', () => {
  const { a, all, pick } = teams('000112')
  const [, b, c, d] = all as [Client, Client, Client, Client]
  pick(b, true)
  pick(c, false)
  pick(d, true)
  mock.timers.tick(30_000)
  assert.equal(a.game.phase, 'reveal')
  assert.deepEqual(a.game.scores.map((s) => [s.score, s.pick === null]), [[0, true], [1, false], [0, true]])
})

test('teams: an offline speaker passes the role on, a kicked player is gone', () => {
  const { a, all, host, pick } = teams('000111')
  const [, b, c, d, e, f] = all as [Client, Client, Client, Client, Client, Client]
  host.drop(e)
  for (const p of [a, b, c, d, f]) pick(p, true)
  assert.equal(a.game.phase, 'reveal')
  a.act('next')
  assert.deepEqual(a.game.players.filter((p) => p.speaker).map((p) => p.id), [b.id, f.id])
  host.receive(a, { t: 'kick', id: b.id })
  assert.equal(a.game.players.length, 5)
  for (const p of [a, c, d, f]) pick(p, true)
  assert.deepEqual([a.game.phase, a.game.scores.map((s) => s.score)], ['reveal', [2, 2]])
})

test('everyone picks a team, only the host moves others, and dealing out is even', () => {
  const { a, all } = lobby(7)
  const [, b, c] = all as [Client, Client, Client]
  a.act('mode', { id: 'teams' })
  b.act('team', { id: b.id, value: 1 })
  b.act('team', { id: c.id, value: 1 })
  assert.deepEqual(a.game.teams.lists, [[], [b.id]])
  a.act('team', { id: c.id, value: 1 })
  assert.deepEqual(a.game.teams.lists, [[], [b.id, c.id]])
  assert.equal(a.game.fits, false)
  b.act('split')
  assert.equal(a.game.teams.free.length, 5)
  for (const n of [2, 3, 4]) {
    a.act('teams', { value: n })
    a.act('split')
    const sizes = a.game.teams.lists.map((l) => l.length)
    assert.equal(sizes.length, n)
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1 && a.game.fits, sizes.join())
  }
  // Fewer teams: whoever was in one of the others has to choose again.
  a.act('teams', { value: 2 })
  assert.equal(a.game.teams.free.length, 3)
  a.act('teams', { value: 5 })
  assert.equal(a.game.teams.lists.length, 2)
})

test('latecomers join during the setup, and only watch after the start', () => {
  const { a, all, host, pick } = lobby(2)
  const early = new Client(host, 'Cem')
  a.act('begin')
  assert.equal(early.game.players.length, 3)
  const late = new Client(host, 'Dora')
  assert.equal(late.game.players.length, 3)
  late.act('pick', { delta: 1 })
  for (const p of [a, all[1]!, early]) pick(p, true)
  assert.equal(late.game.phase, 'reveal')
  late.act('next')
  assert.equal(a.game.phase, 'reveal')
})

test('nonsense changes nothing in any phase', () => {
  const { a, all, host } = lobby(3)
  const check = (phase: string) => {
    for (const p of all) for (const action of RUBBISH) {
      const before = a.got.length
      host.receive(p, { t: 'act', action })
      assert.equal(a.got.length, before, `${phase} ${JSON.stringify(action)?.slice(0, 80)}`)
    }
  }
  check('setup')
  a.act('begin')
  check('pick')
  mock.timers.tick(15_000)
  check('reveal')
  a.act('end')
  assert.equal(a.game.phase, 'over')
  check('over')
})

test('the clock stops with the game', () => {
  const { a, host } = lobby(2)
  a.act('begin')
  host.receive(a, { t: 'stop' })
  const before = a.got.length
  mock.timers.tick(100_000)
  assert.equal(a.got.length, before)
})

test('no view ever holds the hidden value or a pick it must not show', () => {
  for (let seed = 0; seed < 60; seed++) {
    random = dice(seed)
    const n = 1 + (seed % 10)
    const { a, all, host } = lobby(n)
    const watcher = seed % 3 === 0 && n > 1 && n < 10
    if (n > 1 && seed % 2) {
      a.act('mode', { id: 'teams' })
      a.act('split')
    }
    a.act('begin')
    if (watcher) all.push(new Client(host, 'Zoe'))
    let steps = 0
    while (a.game.phase !== 'over' && steps++ < 400) {
      for (const p of all) {
        const v = p.game
        if (v.phase !== 'pick') continue
        assert.deepEqual(Object.keys(v.right!), ['name'])
        const secret = valueOf(v, v.right!.name)
        // A small whole number is also a round or a score.
        if (secret > 100 || secret % 1) assert.ok(!JSON.stringify(v).includes(`:${secret},`), `value of ${v.right!.name}`)
        assert.equal(v.answer, null)
        assert.ok(v.scores.every((s) => s.pick === null))
        const team = v.players.find((x) => x.id === p.id)?.team ?? null
        for (const x of v.players) if (x.id !== p.id && (team === null || x.team !== team)) assert.equal(x.pick, null)
      }
      const dieRoll = random()
      if (dieRoll < 0.1) mock.timers.tick(5_000)
      else if (a.game.phase === 'reveal') a.act('next')
      else all[Math.floor(random() * all.length)]!.act('pick', { delta: random() < 0.5 ? 1 : -1 })
    }
    assert.equal(a.game.phase, 'over')
  }
})
