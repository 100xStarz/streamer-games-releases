import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Host } from '../src/net/host.ts'
import type { Conn } from '../src/net/host.ts'
import { CODE_ALPHABET, cleanCode, LOOK, makeCode, PROTOCOL } from '../src/net/protocol.ts'
import type { ToClient } from '../src/net/protocol.ts'

class FakeConn implements Conn {
  peerId = crypto.randomUUID()
  got: ToClient[] = []
  closed = false
  send(m: ToClient) { this.got.push(structuredClone(m)) }
  close() { this.closed = true }
  get last() { return this.got.at(-1)! }
  get state() {
    const s = this.got.findLast((m) => m.t === 'state')
    assert.ok(s, 'no state received')
    return s
  }
}
const token = (name: string) => `secret-token-of-${name}`
const hello = (name: string, tok = token(name)) => ({ t: 'hello', v: PROTOCOL, name, color: 1, figure: 7, mood: 5, extra: 8, token: tok })

function lobby(...names: string[]) {
  const host = new Host('ABC234', { load: () => [], save() {} })
  const conns = names.map((n) => {
    const c = new FakeConn()
    host.receive(c, hello(n))
    return c
  })
  return { host, conns }
}

test('everyone gets the same view, and no secret tokens', () => {
  const { conns } = lobby('Anna', 'Ben', 'Cem')
  assert.deepEqual(conns[0]!.state.view, conns[2]!.state.view)
  assert.deepEqual(conns[0]!.state.view.players.map((p) => p.name), ['Anna', 'Ben', 'Cem'])
  assert.ok(!JSON.stringify(conns.map((c) => c.got)).includes('secret-token'))
})

test('every part of an avatar is checked and reaches the others', () => {
  const { host, conns: [a] } = lobby('Anna')
  const before = a!.got.length
  for (const [part, count] of Object.entries(LOOK)) {
    for (const bad of [-1, count, 1.5, NaN, Infinity, '1', null, undefined, [0], { a: 1 }]) {
      const c = new FakeConn()
      host.receive(c, { ...hello('Ben'), [part]: bad })
      assert.equal(c.got.length, 0, `${part} ${String(bad)}`)
    }
  }
  assert.equal(a!.got.length, before)
  host.receive(new FakeConn(), { ...hello('Ben'), color: 9, figure: 0, mood: 2, extra: 0 })
  const looks = a!.state.view.players.map(({ color, figure, mood, extra }) => [color, figure, mood, extra])
  assert.deepEqual(looks, [[1, 7, 5, 8], [9, 0, 2, 0]])
})

test('a returning player can come back with a new avatar', () => {
  const { host, conns: [a, b] } = lobby('Anna', 'Ben')
  host.drop(b!)
  host.receive(new FakeConn(), { ...hello('Ben'), figure: 3, extra: 1 })
  assert.deepEqual(a!.state.view.players.map((p) => [p.figure, p.extra]), [[7, 8], [3, 1]])
})

test('the host can switch the game in the lobby, but not while one runs', () => {
  const { host, conns: [a, b] } = lobby('Anna', 'Ben', 'Cem')
  assert.equal(b!.state.view.gameId, null)
  host.receive(a!, { t: 'game', id: 'punktewand' })
  host.receive(a!, { t: 'director', id: b!.state.you })
  host.receive(a!, { t: 'game', id: 'wackelkandidat' })
  assert.equal(b!.state.view.gameId, 'wackelkandidat')
  assert.equal(b!.state.view.directorId, b!.state.you)
  host.receive(a!, { t: 'start' })
  assert.ok(b!.state.view.game)
  host.receive(a!, { t: 'game', id: 'punktewand' })
  assert.equal(b!.state.view.gameId, 'wackelkandidat')
})

test('only the host picks director and game, and only valid ones', () => {
  const { host, conns: [a, b] } = lobby('Anna', 'Ben')
  const ben = b!.state.you
  host.receive(b!, { t: 'director', id: ben })
  host.receive(b!, { t: 'game', id: 'punktewand' })
  assert.equal(a!.state.view.directorId, null)
  assert.equal(a!.state.view.gameId, null)
  host.receive(a!, { t: 'director', id: 'nobody' })
  host.receive(a!, { t: 'game', id: 'unknown' })
  assert.equal(a!.state.view.directorId, null)
  assert.equal(a!.state.view.gameId, null)
  host.receive(a!, { t: 'director', id: ben })
  host.receive(a!, { t: 'game', id: 'punktewand' })
  assert.equal(b!.state.view.directorId, ben)
  assert.equal(b!.state.view.gameId, 'punktewand')
})

test('a dropped player with the same name and PC gets the seat back', () => {
  const { host, conns: [a, b] } = lobby('Anna', 'Ben')
  const seat = b!.state.you
  host.receive(a!, { t: 'director', id: seat })
  host.drop(b!)
  assert.equal(a!.state.view.players[1]!.connected, false)

  const thief = new FakeConn()
  host.receive(thief, hello('Ben', token('someone else')))
  assert.equal(thief.last.t, 'reject')

  const back = new FakeConn()
  host.receive(back, hello('ben', token('Ben')))
  assert.equal(back.state.you, seat)
  assert.equal(back.state.view.players.length, 2)
  assert.equal(back.state.view.directorId, seat)
  assert.equal(back.state.view.players[1]!.peerId, back.peerId)
})

test('rejoining before the drop was noticed replaces the old link', () => {
  const { host, conns: [a, b] } = lobby('Anna', 'Ben')
  const back = new FakeConn()
  host.receive(back, hello('Ben'))
  assert.equal(b!.last.t, 'reject')
  host.drop(b!) // the late close event must not mark the new link as gone
  assert.equal(a!.state.view.players[1]!.connected, true)
})

test('nobody can take over the host seat, even from the same PC', () => {
  const { host, conns: [a] } = lobby('Anna')
  const second = new FakeConn()
  host.receive(second, hello('Anna'))
  assert.equal(second.last.t, 'reject')
  assert.equal(a!.closed, false)
})

test('ten people fit, the eleventh only gets a dropped seat', () => {
  const { host, conns } = lobby(...'ABCDEFGHIJ')
  const late = new FakeConn()
  host.receive(late, hello('K'))
  assert.equal(late.last.t, 'reject')
  host.drop(conns[4]!)
  const later = new FakeConn()
  host.receive(later, hello('L'))
  assert.equal(later.state.view.players.length, 10)
  assert.ok(!later.state.view.players.some((p) => p.name === 'E'))
})

test('leaving frees the seat, ending tells everyone', () => {
  const { host, conns: [a, b, c] } = lobby('Anna', 'Ben', 'Cem')
  host.receive(a!, { t: 'director', id: b!.state.you })
  host.receive(b!, { t: 'leave' })
  assert.deepEqual(a!.state.view.players.map((p) => p.name), ['Anna', 'Cem'])
  assert.equal(a!.state.view.directorId, null)
  host.end()
  assert.equal(c!.last.t, 'ended')
  assert.ok(c!.closed)
})

test('only the host removes people, never themselves, and they may come back as someone new', () => {
  const { host, conns: [a, b, c] } = lobby('Anna', 'Ben', 'Cem')
  const [anna, ben, cem] = [a!, b!, c!].map((x) => x.state.you)
  host.receive(a!, { t: 'director', id: ben })
  const before = a!.got.length
  host.receive(b!, { t: 'kick', id: cem })
  host.receive(b!, { t: 'kick', id: ben })
  for (const id of [anna, 'nobody', '', null, undefined, 7, {}, [ben]]) host.receive(a!, { t: 'kick', id })
  assert.equal(a!.got.length, before)

  host.receive(a!, { t: 'kick', id: ben })
  assert.deepEqual(b!.last, { t: 'reject', reason: 'Der Host hat dich aus der Lobby entfernt.' })
  assert.ok(b!.closed)
  assert.deepEqual(c!.state.view.players.map((p) => p.name), ['Anna', 'Cem'])
  assert.equal(a!.state.view.directorId, null)
  const after = a!.got.length
  host.drop(b!) // the late close event
  host.receive(b!, { t: 'cam', on: true })
  assert.equal(a!.got.length, after)

  const back = new FakeConn()
  host.receive(back, hello('Ben'))
  assert.notEqual(back.state.you, ben)
  assert.equal(back.state.view.players.length, 3)

  host.drop(c!)
  host.receive(a!, { t: 'kick', id: cem })
  assert.deepEqual(a!.state.view.players.map((p) => p.name), ['Anna', 'Ben'], 'an offline seat as well')
})

test('malformed messages and strangers change nothing', () => {
  const { host, conns: [a] } = lobby('Anna')
  const before = a!.got.length
  const stranger = new FakeConn()
  const bad = [
    null, 'x', 7, [], {}, { t: 'cam' }, { t: 'cam', on: 'yes' }, { t: 'director', id: {} }, { t: 'state' },
    { ...hello('Ben'), name: '   ' }, { ...hello('Ben'), name: 'x'.repeat(17) }, { ...hello('Ben'), color: 99 },
    { ...hello('Ben'), color: 1.5 }, { ...hello('Ben'), token: '' }, { t: 'cam', on: true }, { t: 'leave' },
  ]
  for (const m of bad) host.receive(stranger, m)
  assert.equal(a!.got.length, before)
  assert.equal(stranger.got.length, 0)
})

test('a different app version is turned away', () => {
  const { host } = lobby('Anna')
  const old = new FakeConn()
  host.receive(old, { ...hello('Ben'), v: PROTOCOL + 1 })
  assert.equal(old.last.t, 'reject')
})

test('room codes use only readable characters', () => {
  for (let i = 0; i < 500; i++) assert.match(makeCode(), new RegExp(`^[${CODE_ALPHABET}]{6}$`))
  assert.equal(cleanCode(' ab-c 2o34x9 '), 'ABC234')
})

test('the smallest groups: one for Höher oder Tiefer, two for Stadt Land Fluss, four for Gleiche Welle', () => {
  const starts = (id: string, ...names: string[]) => {
    const { host, conns: [a] } = lobby(...names)
    host.receive(a!, { t: 'game', id })
    host.receive(a!, { t: 'start' })
    return !!a!.state.view.game
  }
  assert.equal(starts('hoehertiefer', 'Anna'), true)
  assert.equal(starts('stadtlandfluss', 'Anna'), false)
  assert.equal(starts('stadtlandfluss', 'Anna', 'Ben'), true)
  assert.equal(starts('gleichewelle', 'Anna', 'Ben', 'Cem'), false)
  assert.equal(starts('gleichewelle', 'Anna', 'Ben', 'Cem', 'Dora'), true)
})
