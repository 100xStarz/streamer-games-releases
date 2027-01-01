import { log } from '../net/log.ts'

/** The sliders, from 0 to 100. At 100 everything is as loud as it was made. */
export const levels = { all: 100, effects: 100, voice: 100, muted: false }
export type Level = 'all' | 'effects' | 'voice'

let audio: AudioContext | null = null
/** Every sound goes through one of these. */
let gains: Record<'effects' | 'voice', GainNode> | null = null

/** Squared, because the ear hears half the amplitude as much more than half as loud. */
export const gainOf = (kind: 'effects' | 'voice') => (levels.muted ? 0 : ((levels.all / 100) * (levels[kind] / 100)) ** 2)

function output(kind: 'effects' | 'voice') {
  audio ??= new AudioContext()
  if (gains) return gains[kind]
  gains = { effects: new GainNode(audio, { gain: gainOf('effects') }), voice: new GainNode(audio, { gain: gainOf('voice') }) }
  for (const gain of Object.values(gains)) gain.connect(audio.destination)
  return gains[kind]
}

/** After a change of the levels. Also reaches what is playing right now. */
export function applyLevels() {
  if (!audio || !gains) return
  for (const kind of ['effects', 'voice'] as const) {
    const { gain } = gains[kind]
    gain.cancelScheduledValues(audio.currentTime)
    gain.setValueAtTime(gain.value, audio.currentTime)
    // A jump would click.
    gain.linearRampToValueAtTime(gainOf(kind), audio.currentTime + 0.03)
  }
}

/** Short tones as [frequency in Hz, start in s, length in s]. */
const SOUNDS = {
  buzz: [[196, 0, 0.12], [147, 0.1, 0.28]],
  right: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.3]],
  wrong: [[233, 0, 0.18], [175, 0.17, 0.35]],
  time: [[440, 0, 0.12], [440, 0.2, 0.12], [440, 0.4, 0.3]],
  heart: [[392, 0, 0.2], [311, 0.18, 0.2], [196, 0.36, 0.6]],
  // A school bell, rung twice.
  bell: [0, 0.55].flatMap((at) => [[1319, at, 0.5], [1976, at, 0.35], [1319, at + 0.12, 0.5], [1976, at + 0.12, 0.35]] as [number, number, number][]),
  joker: [[587, 0, 0.1], [880, 0.08, 0.1], [1175, 0.16, 0.25]],
} satisfies Record<string, [number, number, number][]>

export type SoundName = keyof typeof SOUNDS

export function play(name: SoundName) {
  const out = output('effects')
  const audio = out.context
  for (const [hz, start, length] of SOUNDS[name]) {
    const at = audio.currentTime + start!
    const tone = new OscillatorNode(audio, { type: 'triangle', frequency: hz })
    const gain = new GainNode(audio, { gain: 0 })
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.18, at + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, at + length!)
    tone.connect(gain).connect(out)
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
  const out = output('voice')
  try {
    const file = await fetch(url)
    if (!file.ok) throw new Error(`${file.status}`)
    const buffer = await out.context.decodeAudioData(await file.arrayBuffer())
    if (mine !== spoken) return
    voice = new AudioBufferSourceNode(out.context, { buffer })
    voice.connect(out)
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
