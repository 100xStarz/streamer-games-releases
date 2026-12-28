import type { ToClient } from './protocol.ts'

/** The JSON channel refuses messages above 16300 bytes. */
const PART = 14_000

export interface Picture {
  /** Says nothing about the answer. */
  name: string
  data: string
}

export const partsOf = ({ name, data }: Picture) =>
  Array.from({ length: Math.ceil(data.length / PART) }, (_, i): ToClient => ({ t: 'picture', name, at: i * PART, data: data.slice(i * PART, (i + 1) * PART) }))

/** The last pictures the host sent. A colour round has three, and no older one is ever shown again. */
const got = new Map<string, string>()
const KEPT = 3

export function takePicture({ name, at, data }: Extract<ToClient, { t: 'picture' }>) {
  const before = at ? (got.get(name) ?? '') : ''
  if (!at) got.delete(name)
  got.set(name, before + data)
  if (got.size > KEPT) got.delete(got.keys().next().value!)
}
export const pictureData = (name: string) => got.get(name) ?? ''
export const sentPicture = (name: string) => (got.has(name) ? `data:image/webp;base64,${got.get(name)}` : '')
