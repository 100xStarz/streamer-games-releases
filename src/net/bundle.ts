import type { Peer } from 'peerjs'

/** How long an offer or answer waits for the addresses. The dead TURN servers in PeerJS's list can take many seconds. */
const GATHER_MS = 500

interface Message {
  type: string
  dst: string
  payload: { connectionId: string; sdp?: unknown }
}

/**
 * Puts the addresses of this PC into the offer or answer itself. PeerJS sends each one as its own message,
 * up to 15 per connection, and the public broker holds back everything from a host who answers four guests like that.
 */
export function bundle(peer: Peer) {
  const socket = peer.socket as unknown as { send(m: Message): void }
  const send = socket.send.bind(socket)
  /** The connections whose offer or answer is still waiting. */
  const waiting = new Set<string>()
  socket.send = (m) => {
    const id = m.payload?.connectionId
    if (m.type === 'CANDIDATE' && waiting.has(id)) return
    const connection = peer.getConnection(m.dst, id) as { peerConnection: RTCPeerConnection | null } | null
    const pc = connection?.peerConnection
    if ((m.type !== 'OFFER' && m.type !== 'ANSWER') || !pc || pc.iceGatheringState === 'complete') return send(m)
    waiting.add(id)
    const done = () => {
      if (!waiting.delete(id)) return
      clearTimeout(timer)
      send({ ...m, payload: { ...m.payload, sdp: pc.localDescription ?? m.payload.sdp } })
    }
    const timer = setTimeout(done, GATHER_MS)
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && done())
  }
}
