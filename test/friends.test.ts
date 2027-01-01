import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { FriendList, makeSecret, parseFriend, readIdentity, tagOf } from '../src/net/friendlist.ts'
import type { Identity, Link } from '../src/net/friendlist.ts'
import { CODE_ALPHABET, isTag, parseToHost, PROTOCOL } from '../src/net/protocol.ts'

/** The messages that are still being handled. */
const pending = new Set<unknown>()
const settle = async () => {
  while (pending.size) {
    const now = [...pending]
    await Promise.all(now)
    for (const p of now) pending.delete(p)
  }
}
const look = { color: 1, figure: 2, mood: 3, extra: 4 }
const ids = await Promise.all([0, 1, 2].map(async () => readIdentity(await makeSecret())))

/** One PC. Its list survives `restart`, like localStorage. */
class Pc {
  me: Identity
  name: string
  stored: string | undefined
  list!: FriendList
  constructor(me: Identity, name: string) {
    this.me = me
    this.name = name
    this.restart()
  }
  restart() {
    this.list = new FriendList(this.me, this.stored, (t) => (this.stored = t), () => {})
    this.list.setSelf({ name: this.name, ...look, state: 'online' })
  }
  get friends() { return this.list.friends.map((f) => f.name) }
  get requests() { return this.list.requests.map((f) => f.name) }
}
type Spy = (from: 'a' | 'b', m: any) => unknown

/** Two PCs with a wire between them. `spy` may change a message or return null to lose it. */
function wire(a: Pc, b: Pc, spy: Spy = (_f, m) => m, ends: [string, string] = ['end a', 'end b'], seenByB = ends) {
  let open = true
  const sides: Record<'a' | 'b', ReturnType<FriendList['attach']> | null> = { a: null, b: null }
  const early: Record<'a' | 'b', unknown[]> = { a: [], b: [] }
  const close = () => {
    if (!open) return
    open = false
    sides.a?.closed()
    sides.b?.closed()
  }
  const link = (from: 'a' | 'b'): Link => ({
    ours: from === 'a', close,
    ends: () => (from === 'a' ? ends : [seenByB[1], seenByB[0]]),
    send(m) {
      const sent = open && spy(from, JSON.parse(JSON.stringify(m)))
      const to = from === 'a' ? 'b' : 'a'
      if (sent) sides[to] ? pending.add(sides[to]!.receive(sent)) : early[to].push(sent)
    },
  })
  sides.a = a.list.attach(link('a'))
  sides.b = b.list.attach(link('b'))
  for (const s of ['a', 'b'] as const) for (const m of early[s]) pending.add(sides[s]!.receive(m))
  return { close, get open() { return open } }
}
const two = () => [new Pc(ids[0]!, 'Anna'), new Pc(ids[1]!, 'Ben')] as const
async function friends() {
  const [a, b] = two()
  a.list.add(b.me.tag)
  b.list.add(a.me.tag)
  const w = wire(a, b)
  await settle()
  return { a, b, w }
}

test('a tag comes from the key', async () => {
  const { key, tag } = ids[0]!
  assert.ok(isTag(tag))
  assert.equal(await tagOf(key), tag)
  assert.notEqual(tag, ids[1]!.tag)
  const secret = await makeSecret()
  assert.equal((await readIdentity(secret)).tag, (await readIdentity(secret)).tag)
})

test('adding by tag says what is wrong', () => {
  const [a, b] = two()
  assert.match(a.list.add('#K7QM-4XR')!, /8 Zeichen/)
  assert.match(a.list.add('')!, /8 Zeichen/)
  assert.match(a.list.add('#K7QM-4XR0')!, /kein 0/)
  assert.match(a.list.add(a.me.tag)!, /eigener/)
  assert.equal(a.list.add(` #${b.me.tag.slice(0, 4)}-${b.me.tag.slice(4)} `.toLowerCase()), null)
  assert.match(a.list.add(b.me.tag)!, /schon gefragt/)
  assert.deepEqual(a.list.waiting, [b.me.tag])
})

test('ask, accept, and both know what the other one does', async () => {
  const [a, b] = two()
  a.list.add(b.me.tag)
  wire(a, b)
  await settle()
  assert.deepEqual(b.requests, ['Anna'])
  assert.deepEqual([a.friends, b.friends, a.list.statusOf(b.me.tag)], [[], [], null], 'nothing before the yes')
  b.list.accept(a.me.tag)
  await settle()
  assert.deepEqual([a.friends, b.friends, a.list.waiting, b.requests], [['Ben'], ['Anna'], [], []])
  b.list.setSelf({ name: 'Benno', ...look, state: 'game', count: 5, game: 'steilkurve' })
  await settle()
  assert.deepEqual(a.friends, ['Benno'])
  assert.deepEqual({ ...a.list.statusOf(b.me.tag) }, { state: 'game', count: 5, game: 'steilkurve', code: undefined })
  assert.match(a.list.add(b.me.tag)!, /schon Freunde/)
})

test('a no, also when the other one is away', async () => {
  const [a, b] = two()
  a.list.add(b.me.tag)
  const first = wire(a, b)
  await settle()
  b.list.decline(a.me.tag)
  await settle()
  assert.deepEqual([a.list.waiting, b.requests], [[], []])
  first.close()

  a.list.add(b.me.tag)
  const second = wire(a, b)
  await settle()
  second.close()
  b.list.decline(a.me.tag)
  b.restart()
  wire(a, b)
  await settle()
  assert.deepEqual([a.list.waiting, a.friends, b.requests], [[], [], []])
})

test('a request waits through restarts until both are online', async () => {
  const [a, b] = two()
  a.list.add(b.me.tag)
  a.restart()
  const w = wire(a, b)
  await settle()
  w.close()
  b.restart()
  assert.deepEqual(b.requests, ['Anna'])
  b.list.accept(a.me.tag)
  wire(b, a)
  await settle()
  assert.deepEqual([a.friends, b.friends], [['Ben'], ['Anna']])
})

test('requests in both directions are a friendship', async () => {
  const { a, b } = await friends()
  assert.deepEqual([a.friends, b.friends, a.list.waiting, b.list.waiting], [['Ben'], ['Anna'], [], []])
  // Whoever adds someone who already asked says yes.
  const [c, d] = two()
  c.list.add(d.me.tag)
  wire(c, d)
  await settle()
  assert.equal(d.list.add(c.me.tag), null)
  await settle()
  assert.deepEqual([c.friends, d.friends], [['Ben'], ['Anna']])
})

test('a request can be taken back', async () => {
  const [a, b] = two()
  a.list.add(b.me.tag)
  wire(a, b)
  await settle()
  a.list.remove(b.me.tag)
  await settle()
  assert.deepEqual([a.list.waiting, b.requests], [[], []])
})

test('removing a friend reaches both sides, also later', async () => {
  const one = await friends()
  one.a.list.remove(one.b.me.tag)
  await settle()
  assert.deepEqual([one.a.friends, one.b.friends], [[], []])

  const { a, b, w } = await friends()
  w.close()
  a.list.remove(b.me.tag)
  a.restart()
  b.restart()
  assert.deepEqual(b.friends, ['Anna'])
  wire(b, a)
  await settle()
  assert.deepEqual([a.friends, b.friends], [[], []])
  // And it can start again.
  b.list.add(a.me.tag)
  wire(b, a)
  await settle()
  assert.deepEqual(a.requests, ['Ben'])
})

test('nobody can pose as somebody else', async () => {
  for (const [what, spy] of [
    ['a broken signature', (from, m) => (from === 'a' && m.t === 'proof' ? { ...m, sig: btoa('x'.repeat(64)) } : m)],
    ['another key', (from, m) => (from === 'a' && m.t === 'hi' ? { ...m, key: ids[2]!.key } : m)],
    ['the answer to another question', (from, m) => (from === 'b' && m.t === 'hi' ? { ...m, nonce: crypto.randomUUID() } : m)],
    ['no proof at all', (from, m) => (from === 'a' && m.t === 'proof' ? { t: 'wants', name: 'Anna', ...look } : m)],
    ['a key that is no point', (from, m) => (from === 'a' && m.t === 'hi' ? { ...m, key: `${'A'.repeat(43)}.${'A'.repeat(43)}` } : m)],
  ] as [string, Spy][]) {
    const [a, b] = two()
    a.list.add(b.me.tag)
    const w = wire(a, b, spy)
    await settle()
    assert.deepEqual([b.requests, a.friends, w.open], [[], [], false], what)
  }
  // Somebody in between passes everything on, but has to encrypt both halves himself.
  const [a, b] = two()
  a.list.add(b.me.tag)
  const w = wire(a, b, undefined, ['end a', 'end x'], ['end x', 'end b'])
  await settle()
  assert.deepEqual([b.requests, w.open], [[], false], 'somebody in between')
})

test('a friend with another key than before is refused', async () => {
  const { a, b, w } = await friends()
  w.close()
  const saved = JSON.parse(b.stored!)
  saved.friends[0].key = ids[2]!.key
  b.stored = JSON.stringify(saved)
  b.restart()
  const again = wire(a, b)
  await settle()
  assert.equal(again.open, false)
  assert.equal(b.list.statusOf(a.me.tag), null)
})

test('two who call each other at once keep the same connection', async () => {
  mock.timers.enable({ apis: ['Date'] })
  const real = performance.now
  for (const order of [0, 1]) {
    const { a, b, w } = await friends()
    w.close()
    const calls = order ? [wire(a, b), wire(b, a)] : [wire(b, a), wire(a, b)]
    await settle()
    const t = real.call(performance)
    performance.now = () => t + 2_000
    a.list.tick()
    b.list.tick()
    performance.now = real
    assert.equal(calls.filter((c) => c.open).length, 1)
    a.list.setSelf({ name: 'Anna', ...look, state: 'lobby', count: 2, code: 'ABCDEF' })
    await settle()
    assert.equal(b.list.statusOf(a.me.tag)?.code, 'ABCDEF', 'and it works')
  }
  mock.timers.reset()
})

test('after a crash the new connection replaces the old one', async () => {
  const { a, b } = await friends()
  // b never heard of the end of the old connection.
  a.restart()
  for (const again of [() => wire(a, b), () => wire(b, a)]) {
    a.restart()
    again()
    await settle()
    a.list.setSelf({ name: 'Anna', ...look, state: 'lobby', count: 2, code: 'GHJKMN' })
    await settle()
    assert.equal(b.list.statusOf(a.me.tag)?.code, 'GHJKMN')
  }
})

test('the code goes to friends only, and not to someone the host removed', async () => {
  const sent: any[] = []
  const [a, b] = two()
  const c = new Pc(ids[2]!, 'Cem')
  a.list.add(b.me.tag)
  b.list.add(a.me.tag)
  c.list.add(a.me.tag)
  wire(a, b)
  wire(a, c, (from, m) => (from === 'a' && sent.push(m), m))
  await settle()
  const lobby = { name: 'Anna', ...look, state: 'lobby' as const, count: 2 }
  a.list.setSelf({ ...lobby, code: 'ABCDEF' })
  await settle()
  assert.equal(b.list.statusOf(a.me.tag)?.code, 'ABCDEF')
  assert.ok(sent.length && !JSON.stringify(sent).includes('ABCDEF'), 'a request gets no code')
  a.list.ban(b.me.tag)
  await settle()
  assert.equal(b.list.statusOf(a.me.tag)?.code, undefined)
  assert.equal(b.list.statusOf(a.me.tag)?.state, 'lobby')
  // The next lobby is open to them again.
  a.list.setSelf({ name: 'Anna', ...look, state: 'online' })
  a.list.setSelf({ ...lobby, code: 'GHJKMN' })
  await settle()
  assert.equal(b.list.statusOf(a.me.tag)?.code, 'GHJKMN')
})

test('invitations come, can be refused and end with the lobby', async () => {
  const { a, b, w } = await friends()
  const lobby = () => a.list.setSelf({ name: 'Anna', ...look, state: 'lobby', count: 2 })
  lobby()
  a.list.invite(b.me.tag, 'ABCDEF')
  await settle()
  assert.deepEqual([...b.list.invites], [[a.me.tag, 'ABCDEF']])
  assert.ok(a.list.invited.has(b.me.tag))
  b.list.answerInvite(a.me.tag, true)
  await settle()
  assert.deepEqual([b.list.invites.size, a.list.invited.size], [0, 0])
  a.list.invite(b.me.tag, 'ABCDEF')
  await settle()
  a.list.setSelf({ name: 'Anna', ...look, state: 'online' })
  await settle()
  assert.deepEqual([b.list.invites.size, a.list.invited.size], [0, 0])
  lobby()
  a.list.invite(b.me.tag, 'ABCDEF')
  await settle()
  w.close()
  assert.deepEqual([b.list.invites.size, a.list.invited.size], [0, 0])
})

test('strangers cannot invite, and too many messages end the connection', async () => {
  const [a, b] = two()
  a.list.add(b.me.tag)
  const inject: Spy = (from, m) => (from === 'a' && m.t === 'wants' ? { t: 'invite', code: 'ABCDEF' } : m)
  wire(a, b, inject)
  await settle()
  assert.equal(b.list.invites.size, 0)

  const { a: c, b: d, w } = await friends()
  for (let i = 0; i < 60; i++) c.list.setSelf({ name: 'Anna', ...look, state: 'lobby', count: 1 + (i % 2) })
  await settle()
  assert.equal(w.open, false)
  assert.equal(d.list.statusOf(c.me.tag), null)
  assert.deepEqual(d.friends, ['Anna'])
})

test('the last time online is when they were last here', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  const { a, b, w } = await friends()
  mock.timers.setTime(5_000_000)
  w.close()
  mock.timers.setTime(9_000_000)
  a.restart()
  assert.equal(a.list.friends[0]!.seen, 5_000_000)
  assert.equal(b.list.friends[0]!.seen, 5_000_000)
  mock.timers.reset()
})

test('only well formed messages count', () => {
  const person = { name: 'Anna', ...look }
  for (const good of [{ t: 'ping' }, { t: 'none' }, { t: 'wants', ...person }, { t: 'friend', ...person, state: 'online' }, { t: 'friend', ...person, state: 'lobby', count: 4, code: 'ABCDEF' }, { t: 'invite', code: 'ABCDEF' }]) assert.ok(parseFriend(good), JSON.stringify(good))
  for (const bad of [
    null, 7, 'ping', [], {}, { t: '__proto__' }, { t: 'hi' }, { t: 'hi', key: 'x', nonce: 'y', run: 'z' }, { t: 'hi', key: ids[0]!.key, nonce: 'short', run: 'z' }, { t: 'proof', sig: 5 }, { t: 'proof', sig: 'x'.repeat(200) },
    { t: 'wants' }, { t: 'wants', ...person, name: '' }, { t: 'wants', ...person, name: 'x'.repeat(17) }, { t: 'wants', ...person, color: 99 }, { t: 'wants', ...person, rubbish: 'x'.repeat(3_000) },
    { t: 'friend', ...person }, { t: 'friend', ...person, state: 'x' }, { t: 'friend', ...person, state: 'lobby', count: 11 }, { t: 'friend', ...person, state: 'lobby', count: '4' }, { t: 'friend', ...person, state: 'lobby', code: 'ABC' }, { t: 'friend', ...person, state: 'game', game: 'x'.repeat(40) },
    { t: 'invite' }, { t: 'invite', code: 'ABCDE0' },
  ]) assert.equal(parseFriend(bad), null, JSON.stringify(bad)?.slice(0, 80))
})

test('the tag in the lobby is optional and checked', () => {
  const hello = { t: 'hello', v: PROTOCOL, name: 'Anna', ...look, token: 'x'.repeat(20) }
  const tag = CODE_ALPHABET.slice(0, 8)
  assert.deepEqual(parseToHost({ ...hello, tag }), { ...hello, tag })
  for (const bad of [undefined, 5, '', 'ABC', 'ABCDEFG0', `${tag}A`]) assert.deepEqual(parseToHost({ ...hello, tag: bad }), hello)
})
