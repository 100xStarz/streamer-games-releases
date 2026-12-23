import assert from 'node:assert/strict'
import type { Conn, Host } from '../src/net/host.ts'
import { PROTOCOL } from '../src/net/protocol.ts'
import type { ToClient } from '../src/net/protocol.ts'

/** A player in the rule tests, linked straight to the host. */
export class BaseClient implements Conn {
  peerId = crypto.randomUUID()
  got: ToClient[] = []
  host: Host
  constructor(host: Host, name: string) {
    this.host = host
    host.receive(this, { t: 'hello', v: PROTOCOL, name, color: 1, figure: 0, mood: 0, extra: 0, token: `secret-token-of-${name}` })
  }
  send(m: ToClient) { this.got.push(structuredClone(m)) }
  close() {}
  act(a: string, rest = {}) { this.host.receive(this, { t: 'act', action: { a, ...rest } }) }
  get state() {
    const s = this.got.findLast((m) => m.t === 'state')
    assert.ok(s)
    return s
  }
  get id() { return this.state.you }
}

export const NAMES = ['Anna', 'Ben', 'Cem', 'Dora', 'Emil', 'Finn', 'Gül', 'Hugo', 'Ina', 'Jan']

/** Numbers that look random but are the same in every run. */
export function dice(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

/** What nobody may send. Every game has to ignore all of it without a new state. */
export const RUBBISH: unknown[] = [
  null, 7, 'pick', [], {}, { a: null }, { a: 'nichts' }, { a: '__proto__' }, { a: ['pick'] },
  ...['pick', 'unpick', 'team', 'teams', 'mode', 'category', 'rounds', 'turns', 'limit', 'places', 'clue', 'mark', 'joker', 'stop', 'doubt', 'same'].flatMap((a) => [
    { a }, { a, id: null, value: NaN, delta: NaN }, { a, id: 'x', value: 1.5, delta: 2, text: 'x' }, { a, id: {}, value: '4', delta: '1', text: [{}] }, { a, value: -1, text: ['x'.repeat(5000)] }, { a, value: 99, text: Array(999).fill('x') },
  ]),
]
