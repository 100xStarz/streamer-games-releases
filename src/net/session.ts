import { Peer } from 'peerjs'
import type { DataConnection } from 'peerjs'
import { bundle } from './bundle.ts'
import { Host } from './host.ts'
import type { Conn } from './host.ts'
import { log, trace } from './log.ts'
import { keepPictures, takePicture } from './pictures.ts'
import { makeCode, PROTOCOL } from './protocol.ts'
import type { Intent, LobbyView, Profile, ToClient } from './protocol.ts'

// The app's old name. Players never see it, and changing it would lock out older versions.
const PREFIX = 'couchrunde-'
const SILENCE_MS = 12_000
const PING_MS = 3_000
const ATTEMPT_MS = 15_000
const JOIN_MS = 35_000
const REJOIN_MS = 45_000
const NO_BROKER = 'Der Vermittlungsserver ist nicht erreichbar. Prüfe deine Internetverbindung.'

export interface Events {
  onPeer(peer: Peer): void
  onState(view: LobbyView, you: string): void
  onLost(): void
  onEnd(message: string): void
}

export interface Session {
  send(intent: Intent): void
  leave(): void
}

const now = () => performance.now()

/** Open connections survive losing the broker, but nobody could join or call until it is back. */
export function keepBroker(peer: Peer) {
  bundle(peer)
  peer.on('disconnected', () => {
    log('broker lost')
    setTimeout(() => {
      if (!peer.destroyed && peer.disconnected) peer.reconnect()
    }, 3_000)
  })
}

export function openLobby(me: Profile, events: Events): Session {
  let ended = false
  let peer: Peer
  let host: Host
  let local: Conn

  const finish = (message: string) => {
    if (ended) return
    ended = true
    host.end()
    // Leaves time for the goodbye messages.
    setTimeout(() => peer.destroy(), 500)
    events.onEnd(message)
  }

  const start = () => {
    const code = makeCode()
    let opened = false
    host = new Host(code, {
      load: () => JSON.parse(localStorage.usedQuestions ?? '[]'),
      save: (ids) => (localStorage.usedQuestions = JSON.stringify(ids)),
    })
    peer = new Peer(PREFIX + code)
    keepBroker(peer)
    peer.on('open', () => {
      log('broker open (host)')
      if (opened || ended) return
      opened = true
      events.onPeer(peer)
      local = {
        peerId: peer.id,
        send: (m) => {
          if (m.t === 'picture') takePicture(m)
          else if (m.t === 'state' && !ended) {
            keepPictures(m.view.game)
            events.onState(structuredClone(m.view), m.you)
          }
        },
        close() {},
      }
      host.receive(local, { t: 'hello', v: PROTOCOL, ...me })
    })
    peer.on('connection', (c) => accept(c, host))
    peer.on('error', (e) => {
      log(`host error ${e.type}`)
      if (opened || ended) return
      if (e.type === 'unavailable-id') start()
      else finish(NO_BROKER)
    })
  }
  start()

  return {
    send: (intent) => host.receive(local, intent),
    leave: () => finish(''),
  }
}

function accept(c: DataConnection, host: Host) {
  let seen = now()
  const conn: Conn = {
    peerId: c.peer,
    send: (m) => c.open && c.send(m),
    close: () => c.open && c.close({ flush: true }),
  }
  trace('client', c)
  const gone = () => {
    clearInterval(timer)
    host.drop(conn)
  }
  const timer = setInterval(() => {
    if (now() - seen < (c.open ? SILENCE_MS : JOIN_MS)) return
    log('client silent')
    gone()
    c.close()
  }, PING_MS)
  c.on('data', (d) => {
    seen = now()
    if (d === 'ping') void c.send('pong')
    else host.receive(conn, d)
  })
  c.on('close', gone)
  c.on('error', (e) => log(`client error ${e.type}`))
}

export function joinLobby(code: string, me: Profile, events: Events, nothing = 'Keine Lobby mit diesem Code gefunden.'): Session {
  const target = PREFIX + code
  const peer = new Peer()
  let conn: DataConnection | null = null
  let ended = false
  let joined = false // has ever been in the lobby
  let online = false
  let offlineSince = now()
  let attemptAt = -Infinity
  let seen = 0
  let pinged = 0

  const finish = (message: string) => {
    if (ended) return
    ended = true
    clearInterval(timer)
    setTimeout(() => peer.destroy(), 500)
    log(`session end: ${message || 'left'}`)
    events.onEnd(message)
  }

  const lost = () => {
    if (!online) return
    online = false
    offlineSince = now()
    attemptAt = -Infinity
    log('host lost')
    events.onLost()
  }

  const handle = (m: ToClient) => {
    if (m.t === 'state') {
      joined = online = true
      keepPictures(m.view.game)
      events.onState(m.view, m.you)
    } else if (m.t === 'picture') takePicture(m)
    else if (m.t === 'reject') finish(m.reason)
    else finish('Lobby beendet')
  }

  const attempt = () => {
    attemptAt = now()
    conn?.close()
    const c = peer.connect(target, { reliable: true, serialization: 'json' })
    if (!c) return
    conn = c
    log('connecting to host')
    trace('host', c)
    c.on('open', () => {
      seen = now()
      c.send({ t: 'hello', v: PROTOCOL, ...me })
    })
    c.on('data', (d) => {
      if (c !== conn || ended) return
      seen = now()
      if (d !== 'pong') handle(d as ToClient)
    })
    c.on('close', () => c === conn && lost())
    c.on('error', (e) => log(`host connection error ${e.type}`))
  }

  const timer = setInterval(() => {
    const t = now()
    if (online) {
      if (t - seen > SILENCE_MS) lost()
      else if (t - pinged > PING_MS) {
        pinged = t
        void conn?.send('ping')
      }
      return
    }
    if (t - offlineSince > (joined ? REJOIN_MS : JOIN_MS)) {
      finish(
        joined
          ? 'Lobby beendet'
          : peer.open
            ? 'Keine Verbindung zum Host möglich. Kopiere die Diagnose und schick sie weiter.'
            : NO_BROKER,
      )
    } else if (peer.open && t - attemptAt > ATTEMPT_MS) attempt()
  }, 500)

  keepBroker(peer)
  peer.on('open', () => {
    log('broker open (client)')
    if (!joined) events.onPeer(peer)
  })
  peer.on('error', (e) => {
    log(`peer error ${e.type}`)
    if (e.type === 'peer-unavailable' && e.message.includes(target)) {
      if (!joined) finish(nothing)
      // The host may only have a short network dropout: try again in 3 s.
      else attemptAt = now() - ATTEMPT_MS + 3_000
    } else if (peer.destroyed && !joined) finish(NO_BROKER)
  })

  return {
    send: (intent) => void (online && conn?.send(intent)),
    leave: () => {
      if (conn?.open) conn.send({ t: 'leave' })
      finish('')
    },
  }
}
