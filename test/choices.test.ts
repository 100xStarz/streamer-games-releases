import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { categories as fields } from '../src/games/stadtlandfluss/rules.ts'
import { columns } from '../src/games/punktewand/rules.ts'
import { Host } from '../src/net/host.ts'
import { choiceOf } from '../src/ui/choices.ts'
import type { Choice, Send, Setup } from '../src/ui/choices.ts'
import { BaseClient, NAMES } from './client.ts'

// Real timers of a lobby that is left open would keep this process alive.
beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }))
afterEach(() => mock.timers.reset())

/** A player who clicks and goes back like src/app.ts does. */
class Client extends BaseClient {
  made: Choice[] = []
  get game() { return this.state.view.game as Setup & { places: { id: string; by: string }[] } }
  do({ act, id, value, delta }: Send) { this.act(act!, { id, value: Number(value), delta: Number(delta) }) }
  click(send: Send) {
    const choice = choiceOf(this.game, send, this.id)
    if (choice) this.made.push(choice)
    this.do(send)
  }
  back() {
    const at = this.made.findLastIndex((c) => c.fits(this.game, this.state.view.players.filter((p) => p.connected).length))
    if (at < 0) return false
    const { undo } = this.made[at]!
    this.made.length = at
    for (const send of undo) this.do(send)
    return true
  }
}

function lobby(game: string, n = 3) {
  const host = new Host('ABC234', { load: () => [], save() {} })
  const all = NAMES.slice(0, n).map((name) => new Client(host, name)) as [Client, Client, Client, ...Client[]]
  host.receive(all[0], { t: 'game', id: game })
  host.receive(all[0], { t: 'director', id: all[0].id })
  host.receive(all[0], { t: 'start' })
  return { host, all }
}
const [x, y, z] = fields.map((c) => c.id) as [string, string, string]
const ids = (c: Client) => c.game.places.map((p) => p?.id ?? null)

test('own picks go back one by one, those of others stay', () => {
  const { all: [a, b] } = lobby('stadtlandfluss')
  b.click({ act: 'pick', id: x })
  a.click({ act: 'pick', id: y })
  b.click({ act: 'pick', id: z })
  b.click({ act: 'unpick', id: x })
  assert.deepEqual(ids(a).slice(0, 3), [null, y, z])
  b.back()
  assert.deepEqual(ids(a).slice(0, 3), [x, y, z])
  b.back()
  b.back()
  assert.deepEqual(ids(a).slice(0, 3), [null, y, null])
  assert.equal(b.back(), false)
})

test('a pick that someone else made first or removed is skipped', () => {
  const { all: [a, b, c] } = lobby('stadtlandfluss')
  c.click({ act: 'pick', id: y })
  b.click({ act: 'pick', id: x })
  // Too late: it belongs to Ben.
  const stale = choiceOf({ ...c.game, places: [null] } as unknown as Setup, { act: 'pick', id: x }, c.id)!
  c.made.push(stale)
  c.back()
  assert.deepEqual(ids(a).slice(0, 2), [null, x], 'the older choice goes back instead')
  a.click({ act: 'unpick', id: x })
  assert.equal(b.back(), false)
})

test('settings go back in order, and a lost category returns with its place', () => {
  const { all: [a] } = lobby('stadtlandfluss')
  a.click({ act: 'rounds', value: '8' })
  a.click({ act: 'rounds', value: '8' })
  a.click({ act: 'limit', value: '60' })
  a.act('classic')
  const full = ids(a)
  a.click({ act: 'places', value: '5' })
  assert.equal(a.game.places.length, 5)
  a.back()
  assert.deepEqual(ids(a), full)
  a.back()
  a.back()
  assert.deepEqual([a.game.rounds, a.game.limit, a.back()], [5, 120, false])
})

test('mixing and other buttons cannot be taken back', () => {
  const { all: [a] } = lobby('stadtlandfluss')
  for (const act of ['shuffle', 'classic', 'split', 'all', 'begin']) assert.equal(choiceOf(a.game, { act }, a.id), null)
  a.act('classic')
  a.act('begin')
  assert.equal(choiceOf(a.game, { act: 'pick', id: x }, a.id), null, 'nothing counts after the start')
})

test('Punktewand: a played column does not come back', () => {
  const { all: [a, b] } = lobby('punktewand')
  const { id } = columns[3]!
  b.click({ act: 'pick', id })
  b.click({ act: 'unpick', id })
  const places = () => (b.game.setup as { places: ({ id: string } | null)[] }).places
  assert.equal(b.made[1]!.fits({ ...b.game, setup: { places: places() as never, played: [id] } }, 3), false)
  b.back()
  assert.equal(places()[0]!.id, id)
  b.back()
  assert.equal(places()[0], null)
  assert.equal(a.back(), false)
})

test('teams: back to the team before, for the host also mode, categories and the number of teams', () => {
  const { all: [a, b] } = lobby('hoehertiefer')
  a.click({ act: 'mode', id: 'teams', value: 'teams' })
  const lists = () => (a.game.teams as { lists: string[][] }).lists
  b.click({ act: 'team', id: b.id, value: '0' })
  assert.equal(b.back(), false, 'the rules know no way out of the first team')
  b.click({ act: 'team', id: b.id, value: '1' })
  assert.ok(lists()[1]!.includes(b.id))
  b.back()
  assert.ok(lists()[0]!.includes(b.id))
  a.click({ act: 'teams', id: '3', value: '3' })
  b.click({ act: 'team', id: b.id, value: '2' })
  b.click({ act: 'team', id: b.id, value: '1' })
  a.back()
  assert.equal(lists().length, 2)
  assert.equal(b.back(), false, 'the third team is gone')
  const all = a.game.chosen!
  a.click({ act: 'category', id: all[2]! })
  assert.equal(a.game.chosen!.length, all.length - 1)
  a.back()
  assert.deepEqual(a.game.chosen, all)
  a.back()
  assert.equal(a.game.mode, 'alle')
})

test('Gleiche Welle: turns and teams', () => {
  const { all: [a, b] } = lobby('gleichewelle', 4)
  a.click({ act: 'turns', value: '4' })
  for (const value of ['0', '1']) b.click({ act: 'team', id: b.id, value })
  b.back()
  a.back()
  assert.equal(a.game.turns, 6)
  assert.ok((a.game.setup as { lists: string[][] }).lists[0]!.includes(b.id))
})

test('Werwölfe: cards go back while there is room for them', () => {
  const { host, all } = lobby('werwoelfe', 8)
  const [a] = all
  const deck = structuredClone(a.game.deck!)
  a.click({ act: 'role', id: deck.roles[0]! })
  a.click({ act: 'wolves', delta: '1' })
  assert.deepEqual([a.game.deck!.wolves, a.game.deck!.roles.length], [deck.wolves + 1, deck.roles.length - 1])
  a.back()
  a.back()
  assert.deepEqual([a.game.deck!.wolves, a.game.deck!.roles.toSorted()], [deck.wolves, deck.roles.toSorted()])
  a.click({ act: 'role', id: deck.roles[0]! })
  for (const p of all.slice(4)) host.drop(p)
  assert.equal(a.back(), false, 'not enough people for that card')
})
