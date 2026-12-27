import type { OwnFile } from '../../pictures.ts'
import pictureBank from './pictures.json' with { type: 'json' }
import type { Question } from './rules.ts'

export interface OwnQuestion extends Question {
  category: string
  /** The picture itself as base64 WebP. It is in no installer, so the host sends it to the others. */
  data: string
}

let own: OwnQuestion[] = []
export const ownQuestions = () => own

const MAX_BYTES = 120 * 1024

async function shrink(file: string) {
  const picture = await createImageBitmap(await (await fetch(`/pictures/${encodeURIComponent(file)}`)).blob())
  const scale = Math.min(1, 1280 / picture.width, 720 / picture.height)
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale)))
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  let blob: Blob
  let quality = 0.85
  do blob = await canvas.convertToBlob({ type: 'image/webp', quality })
  while (blob.size > MAX_BYTES && (quality -= 0.15) > 0.2)
  return btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join(''))
}

/** Reads the host's private folder. A file that is no picture is left out. */
export async function loadOwn() {
  const files: OwnFile[] = await fetch('/pictures/').then((r) => r.json(), () => [])
  const loaded: OwnQuestion[] = []
  for (const { file, category, value, answer } of files) {
    const data = await shrink(file).catch(() => null)
    const question = pictureBank.categories.find((c) => c.id === category)!.own
    if (data) loaded.push({ id: `own-${file}`, category, value, question, answer, accepted: [], image: crypto.randomUUID(), data })
  }
  own = loaded
}
