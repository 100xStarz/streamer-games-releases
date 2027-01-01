import { pictureData } from '../../net/pictures.ts'
import { BATCH_MAX, GRID, paintAll, paintStroke, pointCount, POINTS_MAX, pointText, STROKES_MAX, unpacked, visible } from './ink.ts'

/** What the screen shows of the pad. */
export interface Pen {
  ink: number
  wide: boolean
  /** There is something to undo, something to see, and no room for more. */
  used: boolean
  blank: boolean
  full: boolean
}

/** New points go to the host this often. */
const SEND_MS = 250
/** Grid units between two points. Closer ones add nothing. */
const STEP = 6

/** The own canvas. It draws at once and tells the host in small batches. */
export class Pad {
  private ink = 0
  private wide = false
  private name: string | null = null
  private strokes: string[] = []
  private queue: string[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  /** The last point while the pen is down. */
  private at: [number, number] | null = null
  private canvas: HTMLCanvasElement | null = null
  private send: (name: string, steps: string[]) => void

  constructor(send: (name: string, steps: string[]) => void) {
    this.send = send
  }

  get pen(): Pen {
    const { ink, wide, strokes } = this
    return { ink, wide, used: strokes.length > 0, blank: !visible(strokes).length, full: strokes.length >= STROKES_MAX || pointCount(strokes) >= POINTS_MAX }
  }

  take(ink: number) { this.ink = ink }
  widen(wide: boolean) { this.wide = wide }

  /** Goes on with the canvas the host has: on a new question, after a pause, and after coming back. */
  open(name: string | null, again: boolean) {
    if (name === this.name && !again) return
    clearTimeout(this.timer)
    Object.assign(this, { name, strokes: name ? unpacked(pictureData(name)) : [], queue: [], timer: undefined, at: null, canvas: null })
  }

  down(x: number, y: number) {
    if (!this.name || this.pen.full) return
    this.at = null
    this.strokes.push(`${this.ink}${Number(this.wide)}`)
    this.queue.push(this.strokes.at(-1)!)
    this.add(x, y)
  }

  move(x: number, y: number) {
    if (this.at && Math.hypot(x - this.at[0], y - this.at[1]) >= STEP && !this.pen.full) this.add(x, y)
  }

  up() { this.at = null }

  undo() { if (this.strokes.length) this.step('-', () => this.strokes.pop()) }
  clear() { if (!this.pen.blank && this.strokes.length < STROKES_MAX) this.step('x', () => this.strokes.push('x')) }

  flush() {
    clearTimeout(this.timer)
    this.timer = undefined
    while (this.name && this.queue.length) {
      let size = 0
      const fits = this.queue.findIndex((step) => (size += step.length) > BATCH_MAX)
      this.send(this.name, this.queue.splice(0, fits < 1 ? this.queue.length : fits))
    }
  }

  /** Fills a canvas that is new on the page. */
  paint(canvas: HTMLCanvasElement) {
    if (canvas === this.canvas) return
    this.canvas = canvas
    paintAll(canvas, this.strokes)
  }

  private add(x: number, y: number) {
    const inside = (n: number, max: number) => Math.round(Math.max(0, Math.min(max, n)))
    this.at = [inside(x, GRID[0]), inside(y, GRID[1])]
    const point = pointText(...this.at)
    const stroke = (this.strokes[this.strokes.length - 1] += point)
    // Long ones are cut, so every batch stays small.
    const open = this.queue.at(-1)
    if (open && open !== '-' && open !== 'x' && open.length < BATCH_MAX / 2) this.queue[this.queue.length - 1] += point
    else this.queue.push(`+${point}`)
    if (this.canvas) paintStroke(this.canvas.getContext('2d')!, stroke, (stroke.length >> 2) - 1)
    this.soon()
  }

  private step(step: string, apply: () => void) {
    this.at = null
    apply()
    this.queue.push(step)
    if (this.canvas) paintAll(this.canvas, this.strokes)
    this.soon()
  }

  private soon() { this.timer ??= setTimeout(() => this.flush(), SEND_MS) }
}

const painted = new WeakMap<HTMLCanvasElement, string>()
/** Fills the canvases of the others, each of them once. */
export function paintSheets(root: Element) {
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas[data-ink]')) {
    const name = canvas.dataset.ink!
    if (painted.get(canvas) === name) continue
    painted.set(canvas, name)
    paintAll(canvas, unpacked(pictureData(name)))
  }
}
