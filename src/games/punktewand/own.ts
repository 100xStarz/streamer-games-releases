import type { OwnFile } from '../../pictures.ts'
import colorBank from './colors.json' with { type: 'json' }
import pictureBank from './pictures.json' with { type: 'json' }
import type { ColorTask, Question } from './rules.ts'

export interface OwnQuestion extends Question {
  category: string
  /** The picture itself as base64 WebP. It is in no installer, so the host sends it to the others. */
  data: string
}

/** A colour task with its pictures as base64 WebP. The bundled ones take the same way to the others as the private ones. */
export interface ReadyTask extends ColorTask {
  grey: string
  mask: string
  full: string
  size: [number, number]
}

let own: OwnQuestion[] = []
export const ownQuestions = () => own
let ready: ReadyTask[] = []
export const readyTasks = () => ready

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
  return toBase64(blob)
}

const toBase64 = async (blob: Blob) => btoa(Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join(''))

async function readTask(task: ColorTask): Promise<ReadyTask> {
  const [grey, mask, full] = await Promise.all(['grau', 'maske', 'voll'].map(async (kind) => {
    const name = `${task.file}-${kind}`
    const answer = await fetch(task.free ? new URL(`./colors/${name}.webp`, import.meta.url) : `/pictures/${encodeURIComponent(`Farbtreffer/${name}.webp`)}`)
    if (!answer.ok) throw new Error(`${name} is missing`)
    const blob = await answer.blob()
    const { width, height } = await createImageBitmap(blob)
    return { data: await toBase64(blob), size: [width, height] as [number, number] }
  }))
  if (String(grey!.size) !== String(mask!.size) || String(grey!.size) !== String(full!.size)) throw new Error(`${task.file} has different sizes`)
  return { ...task, grey: grey!.data, mask: mask!.data, full: full!.data, size: grey!.size }
}

/** Only tasks with three readable pictures can be drawn. A host without the private folder has the bundled ones. */
export async function loadTasks() {
  const read = await Promise.allSettled(colorBank.tasks.map(readTask))
  ready = read.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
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
