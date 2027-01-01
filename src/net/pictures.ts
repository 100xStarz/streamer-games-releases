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

/** The pictures the host sent for what is on the table now. */
const got = new Map<string, string>()

export function takePicture({ name, at, data }: Extract<ToClient, { t: 'picture' }>) {
  got.set(name, (at ? (got.get(name) ?? '') : '') + data)
}
/** After a new view: what it does not name is over. */
export function keepPictures(view: unknown) {
  const text = got.size ? JSON.stringify(view) : ''
  for (const name of got.keys()) if (!text.includes(name)) got.delete(name)
}
export const pictureData = (name: string) => got.get(name) ?? ''
export const sentPicture = (name: string) => (got.has(name) ? `data:image/webp;base64,${got.get(name)}` : '')
