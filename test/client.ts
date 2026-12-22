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
