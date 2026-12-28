import { pictureData } from '../../net/pictures.ts'
import { colorize } from './color.ts'

type Scale = 1 | 2
/** The greyed picture and its mask as pixels. */
type Pixels = Record<Scale, { grey: ImageData; mask: ImageData }>
let current: { name: string; pixels: Pixels | null } = { name: '', pixels: null }
const painted = new WeakMap<HTMLCanvasElement, string>()

async function pixelsOf(name: string, scale: Scale) {
  const bytes = Uint8Array.from(atob(pictureData(name)), (c) => c.charCodeAt(0))
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { colorSpaceConversion: 'none' })
  const [w, h] = sizeAt([bitmap.width, bitmap.height], scale)
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!
  g.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return g.getImageData(0, 0, w, h)
}

/** Copies above the tiles have half the pixels in both directions, so ten of them stay cheap. */
export const sizeAt = ([w, h]: [number, number], scale: Scale): [number, number] => [Math.ceil(w / scale), Math.ceil(h / scale)]

/** Fills every canvas that has a new colour. `again` runs once the pictures of a new round are decoded. */
export function paint(root: Element, again: () => void) {
  const list = [...root.querySelectorAll<HTMLCanvasElement>('canvas[data-paint]')]
  const [first] = list
  if (!first) return
  const { grey, mask } = first.dataset as { grey: string; mask: string }
  if (current.name !== grey) {
    // Without its picture there is nothing to decode. The next state tries again.
    if (!pictureData(grey) || !pictureData(mask)) return
    const mine = (current = { name: grey, pixels: null as Pixels | null })
    void Promise.all([pixelsOf(grey, 1), pixelsOf(mask, 1), pixelsOf(grey, 2), pixelsOf(mask, 2)]).then(([a, b, c, d]) => {
      mine.pixels = { 1: { grey: a, mask: b }, 2: { grey: c, mask: d } }
      if (mine === current) again()
    })
  }
  const { pixels } = current
  if (!pixels) return
  for (const canvas of list) {
    const key = `${grey} ${canvas.dataset.paint}`
    if (painted.get(canvas) === key) continue
    painted.set(canvas, key)
    const from = pixels[canvas.dataset.half ? 2 : 1]
    const out = new ImageData(from.grey.width, from.grey.height)
    colorize(from.grey.data, from.mask.data, Number(canvas.dataset.paint), out.data)
    canvas.getContext('2d')!.putImageData(out, 0, 0)
  }
}
