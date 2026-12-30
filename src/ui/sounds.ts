import { log } from '../net/log.ts'

let audio: AudioContext | null = null

/** Short tones as [frequency in Hz, start in s, length in s]. */
const SOUNDS = {
  buzz: [[196, 0, 0.12], [147, 0.1, 0.28]],
  right: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.3]],
  wrong: [[233, 0, 0.18], [175, 0.17, 0.35]],
  time: [[440, 0, 0.12], [440, 0.2, 0.12], [440, 0.4, 0.3]],
  heart: [[392, 0, 0.2], [311, 0.18, 0.2], [196, 0.36, 0.6]],
  joker: [[587, 0, 0.1], [880, 0.08, 0.1], [1175, 0.16, 0.25]],
} satisfies Record<string, [number, number, number][]>

export type SoundName = keyof typeof SOUNDS

export function play(name: SoundName) {
  audio ??= new AudioContext()
  for (const [hz, start, length] of SOUNDS[name]) {
    const at = audio.currentTime + start!
    const tone = new OscillatorNode(audio, { type: 'triangle', frequency: hz })
    const gain = new GainNode(audio, { gain: 0 })
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.18, at + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, at + length!)
    tone.connect(gain).connect(audio.destination)
    tone.start(at)
    tone.stop(at + length!)
  }
}

let voice: AudioBufferSourceNode | null = null
let spoken = 0

/** Plays a recording and cuts off the one before it. The app protocol has no range requests, so an <audio> element would not do. */
export async function speak(url: string) {
  hush()
  const mine = spoken
  audio ??= new AudioContext()
  try {
    const file = await fetch(url)
    if (!file.ok) throw new Error(`${file.status}`)
    const buffer = await audio.decodeAudioData(await file.arrayBuffer())
    if (mine !== spoken) return
    voice = new AudioBufferSourceNode(audio, { buffer })
    voice.connect(audio.destination)
    voice.start()
  } catch (e) {
    // The subtitle is there anyway.
    log(`voice ${e}`)
  }
}

export function hush() {
  spoken++
  voice?.stop()
  voice = null
}
