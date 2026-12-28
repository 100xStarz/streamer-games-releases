import { readFileSync } from 'node:fs'
import colorBank from '../src/games/punktewand/colors.json' with { type: 'json' }
import type { ReadyTask } from '../src/games/punktewand/own.ts'

/** Width and height of a plain WebP, lossy or lossless, or null for anything else, metadata included. */
export function webpSize(data: Buffer): [number, number] | null {
  if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WEBP') return null
  // 14 bits each, in lossless files one less than the size.
  if (data.toString('latin1', 12, 16) === 'VP8 ') return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff]
  if (data.toString('latin1', 12, 16) !== 'VP8L') return null
  const bits = data.readUInt32LE(21)
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
}

/** The bundled colour tasks as the host's app loads them. */
export const bundled: ReadyTask[] = colorBank.tasks.filter((t) => t.free).map((t) => {
  const [grey, mask, full] = ['grau', 'maske', 'voll'].map((kind) => readFileSync(new URL(`../src/games/punktewand/colors/${t.file}-${kind}.webp`, import.meta.url))) as [Buffer, Buffer, Buffer]
  return { ...t, grey: grey.toString('base64'), mask: mask.toString('base64'), full: full.toString('base64'), size: webpSize(grey)! }
})
