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

/** The last picture the host sent. */
let got: Picture = { name: '', data: '' }

export function takePicture({ name, at, data }: Extract<ToClient, { t: 'picture' }>) {
  got = { name, data: at ? got.data + data : data }
}
export const sentPicture = (name: string) => (got.name === name ? `data:image/webp;base64,${got.data}` : '')
