import type { MediaConnection, Peer } from 'peerjs'
import { log, trace } from './log.ts'
import type { PlayerView } from './protocol.ts'

const RETRY_MS = 15_000
const CONNECT_MS = 4_000
const MAX_BITRATE = 150_000 // times 9 viewers = about 1.4 Mbit/s upload

/** The id is only a wish: without that camera it is the default one. */
export const openCamera = (deviceId?: string) =>
  navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 180, frameRate: 15, deviceId: deviceId || undefined }, audio: false })

/**
 * Webcam mesh: everyone with a camera calls everyone else, one way, video only.
 * Player ids and room state still go through the host.
 */
export class Cams {
  own: MediaStream | null = null
  private peer: Peer | null = null
  private outgoing = new Map<string, { call: MediaConnection; at: number }>()
  private incoming = new Map<string, MediaStream>()
  private targets: string[] = []
  private onChange: () => void

  constructor(onChange: () => void) {
    this.onChange = onChange
    setInterval(() => this.sync(), 2_000)
  }

  attach(peer: Peer) {
    this.peer = peer
    peer.on('call', (call) => {
      call.answer()
      trace('cam in', call)
      call.on('stream', (stream) => {
        this.incoming.set(call.peer, stream)
        this.onChange()
      })
      call.on('error', (e) => log(`cam in error ${e.type}`))
    })
  }

  streamOf = (p: PlayerView, you: string) =>
    p.id === you ? this.own : p.cam ? (this.incoming.get(p.peerId) ?? null) : null

  /** Throws the getUserMedia error when there is no usable camera. */
  async start(deviceId?: string) {
    const stream = await openCamera(deviceId)
    this.own = stream
    return stream
  }

  stop() {
    this.own?.getTracks().forEach((t) => t.stop())
    this.own = null
    this.sync()
  }

  update(players: PlayerView[], you: string) {
    this.targets = players.filter((p) => p.connected && p.id !== you).map((p) => p.peerId)
    this.sync()
  }

  /** Called when the lobby is over. */
  reset() {
    this.targets = []
    this.stop()
    this.incoming.clear()
    this.peer = null
  }

  /** Starts one call at a time: the public broker drops clients that signal many calls at once. */
  private sync() {
    const wanted = this.own ? this.targets : []
    let connecting = false
    for (const [id, { call, at }] of this.outgoing) {
      const alive = isAlive(call)
      const age = performance.now() - at
      if (wanted.includes(id) && (alive || age < RETRY_MS)) {
        connecting ||= !alive && age < CONNECT_MS
        continue
      }
      call.close()
      this.outgoing.delete(id)
    }
    const next = wanted.find((id) => !this.outgoing.has(id))
    if (!next || connecting || !this.own || !this.peer?.open) return
    const call = this.peer.call(next, this.own)
    if (!call) return
    this.outgoing.set(next, { call, at: performance.now() })
    trace('cam out', call)
    call.on('error', (e) => log(`cam out error ${e.type}`))
    const pc = call.peerConnection
    pc.addEventListener('iceconnectionstatechange', () => {
      if (pc.iceConnectionState !== 'connected') return
      void limitBitrate(pc)
      this.sync()
    })
  }
}

const isAlive = (call: MediaConnection) =>
  ['connected', 'completed'].includes(call.peerConnection?.iceConnectionState ?? '')

async function limitBitrate(pc: RTCPeerConnection) {
  for (const sender of pc.getSenders()) {
    const params = sender.getParameters()
    for (const e of params.encodings) e.maxBitrate = MAX_BITRATE
    await sender.setParameters(params).catch((e) => log(`bitrate limit failed ${e.name}`))
  }
}
