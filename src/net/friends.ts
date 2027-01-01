import { Peer } from 'peerjs'
import type { DataConnection } from 'peerjs'
import { clock } from './friendlist.ts'
import type { FriendList } from './friendlist.ts'
import { log } from './log.ts'
import { keepBroker } from './session.ts'

const PREFIX = 'streamer-games-freund-'

const between = (from: number, to: number) => from + Math.random() * (to - from)

/** Keeps the list connected through the public broker. Returns how to stop. */
export function connectFriends(list: FriendList) {
  let peer: Peer
  let stopped = false
  let retry = 0
  /** The call that is on its way. The broker drops clients that signal many at once, so there is only one. */
  let calling: { until: number; give(): void } | null = null
  let pause = 0
  /** When to call somebody again. */
  const next = new Map<string, number>()

  const use = (c: DataConnection, ours: boolean, ready?: () => void) => {
    let contact: ReturnType<FriendList['attach']> | null = null
    const ends = (): [string, string] => {
      const [own, other] = [c.peerConnection.localDescription, c.peerConnection.remoteDescription].map((d) => /a=fingerprint:(\S+ \S+)/.exec(d?.sdp ?? '')?.[1]?.toUpperCase())
      if (!own || !other) throw new Error('no fingerprint')
      return [own, other]
    }
    c.on('open', () => {
      ready?.()
      if (stopped) return c.close()
      contact = list.attach({ ours, send: (m) => c.open && void c.send(m), close: () => c.close(), ends })
    })
    c.on('data', (d) => void contact?.receive(d))
    c.on('close', () => contact?.closed())
    c.on('error', (e) => log(`friend error ${e.type}`))
  }

  const start = () => {
    peer = new Peer(PREFIX + list.me.tag)
    keepBroker(peer)
    peer.on('open', () => log('broker open (friends)'))
    peer.on('connection', (c) => {
      if (c.serialization !== 'json') return c.close()
      use(c, false)
      // Calls that never arrive.
      setTimeout(() => c.open || c.close(), 20_000)
    })
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') calling?.give()
      else log(`friends error ${e.type}`)
    })
    // After a crash the broker holds the address for a while.
    peer.on('close', () => {
      if (!stopped) retry = window.setTimeout(start, between(10_000, 20_000))
    })
  }

  const call = (tag: string) => {
    next.set(tag, clock() + between(45_000, 75_000))
    const c = peer.connect(PREFIX + tag, { reliable: true, serialization: 'json' })
    if (!c) return
    const done = () => {
      calling = null
      pause = clock() + 1_000
    }
    calling = { until: clock() + 12_000, give() { done(); c.close() } }
    use(c, true, done)
  }

  const timer = setInterval(() => {
    list.tick()
    if (calling && clock() > calling.until) calling.give()
    const due = list.targets().filter((t) => (next.get(t) ?? 0) < clock())
    if (!calling && peer.open && clock() > pause && due.length) call(due.reduce((a, b) => ((next.get(a) ?? 0) <= (next.get(b) ?? 0) ? a : b)))
    // Somebody who was here a moment ago may be back soon.
    for (const f of list.friends) if (list.isLinked(f.tag)) next.set(f.tag, clock() + between(3_000, 8_000))
  }, 1_000)

  start()
  return () => {
    stopped = true
    clearInterval(timer)
    clearTimeout(retry)
    list.disconnect()
    peer.destroy()
  }
}
