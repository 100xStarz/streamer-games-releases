import type { DataConnection, MediaConnection } from 'peerjs'

const lines: string[] = []

/** Connection evidence for the "Diagnose kopieren" button. Never log names, room codes or IP addresses. */
export function log(text: string) {
  lines.push(`${new Date().toISOString().slice(11, 23)} ${text}`)
  if (lines.length > 400) lines.shift()
}

export const report = () =>
  [`Streamer Games ${__APP_VERSION__}`, navigator.userAgent, new Date().toISOString(), ...lines].join('\n')

/** Logs how a connection gets through the routers: host = same network, srflx = direct, relay = via TURN. */
export function trace(label: string, c: DataConnection | MediaConnection) {
  const seen = new Set<string>()
  const pc = c.peerConnection
  pc?.addEventListener('icecandidate', (e) => e.candidate?.type && seen.add(e.candidate.type))
  // One line per server: Chromium repeats the error for every network adapter.
  const failed = new Set<string>()
  pc?.addEventListener('icecandidateerror', (e) => {
    if (failed.has(e.url)) return
    failed.add(e.url)
    log(`${label} ice error ${e.errorCode} ${e.url} ${e.errorText}`)
  })
  pc?.addEventListener('iceconnectionstatechange', async () => {
    log(`${label} ice ${pc.iceConnectionState}, own candidates: ${[...seen].join(' ') || 'none'}`)
    if (pc.iceConnectionState !== 'connected') return
    const stats = await pc.getStats()
    for (const s of stats.values()) {
      if (s.type !== 'candidate-pair' || !s.nominated) continue
      const local = stats.get(s.localCandidateId)
      const remote = stats.get(s.remoteCandidateId)
      log(`${label} path ${local?.candidateType}>${remote?.candidateType} ${local?.protocol} rtt ${Math.round((s.currentRoundTripTime ?? 0) * 1000)} ms`)
    }
  })
}
