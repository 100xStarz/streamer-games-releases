/** Every canvas has the same grid, whatever the size of the window. */
export const GRID = [2000, 1000] as const
/** Per canvas. A minute of fast writing stays far below it. */
export const POINTS_MAX = 8000
export const STROKES_MAX = 600
/** Per message, so none gets near the 16300 bytes of the channel. */
export const BATCH_MAX = 2000
/** The last one takes away what is there. */
export const INKS = ['Schwarz', 'Rot', 'Blau', 'Grün', 'Radierer'] as const
const ERASER = 4
const COLORS = ['#1c1b22', '#d3202f', '#1f4fd0', '#15803d']
const WIDTHS = [[13, 30], [60, 120]] as const

/** A stroke is text: its ink, its width, and four characters for every point. */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const POINTS = /^([A-Za-z0-9_-]{4})+$/
/** Takes everything away, but can be undone like a stroke. */
const CLEAR = 'x'

const two = (n: number) => DIGITS[n >> 6]! + DIGITS[n & 63]!
const one = (text: string, at: number) => DIGITS.indexOf(text[at]!) * 64 + DIGITS.indexOf(text[at + 1]!)
export const pointText = (x: number, y: number) => two(x) + two(y)
export function pointsOf(text: string) {
  const points: [number, number][] = []
  for (let i = 0; i < text.length; i += 4) points.push([one(text, i), one(text, i + 2)])
  return points
}
/** How many points some strokes have. The two characters for ink and width do not count. */
export const pointCount = (strokes: string[]) => strokes.reduce((n, s) => n + (s.length >> 2), 0)

/**
 * The strokes after these steps, or null if any of them is malformed or too much.
 * A step is a new stroke, '+' and more points for the last one, '-' for undo, or 'x' for clear.
 */
export function drawn(strokes: string[], steps: unknown): string[] | null {
  if (!Array.isArray(steps) || !steps.length || steps.length > STROKES_MAX) return null
  const next = [...strokes]
  let size = 0
  for (const step of steps) {
    if (typeof step !== 'string' || (size += step.length) > BATCH_MAX * 8) return null
    if (step === '-') {
      if (!next.pop()) return null
    } else if (step === CLEAR) next.push(CLEAR)
    else {
      const more = step[0] === '+'
      const points = step.slice(more ? 1 : 2)
      if (!POINTS.test(points) || (!more && !/^[0-4][01]/.test(step)) || pointsOf(points).some(([x, y]) => x > GRID[0] || y > GRID[1])) return null
      const last = next.at(-1)
      if (!more) next.push(step)
      else if (!last || last === CLEAR) return null
      else next[next.length - 1] = last + points
    }
  }
  return next.length > STROKES_MAX || pointCount(next) > POINTS_MAX ? null : next
}

/** What is still to be seen. What was cleared is nobody else's business. */
export const visible = (strokes: string[]) => strokes.slice(strokes.lastIndexOf(CLEAR) + 1)
export const isBlank = (strokes: string[]) => visible(strokes).every((s) => s[0] === String(ERASER))

/** Strokes to data for the channel, and back. */
export const packed = (strokes: string[]) => strokes.join(' ')
export const unpacked = (data: string) => (data ? data.split(' ') : [])

/** Draws one stroke, or only what was added behind the point number `from`. */
export function paintStroke(ctx: CanvasRenderingContext2D, stroke: string, from = 0) {
  const ink = Number(stroke[0])
  const points = pointsOf(stroke.slice(2 + 4 * Math.max(0, from - 1)))
  const scale = ctx.canvas.width / GRID[0]
  ctx.globalCompositeOperation = ink === ERASER ? 'destination-out' : 'source-over'
  ctx.strokeStyle = COLORS[ink] ?? '#000'
  ctx.lineWidth = WIDTHS[ink === ERASER ? 1 : 0][Number(stroke[1]) as 0 | 1] * scale
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  // A dot is a line to the same place.
  for (const [i, [x, y]] of [points[0]!, ...points].entries()) i ? ctx.lineTo(x * scale, y * scale) : ctx.moveTo(x * scale, y * scale)
  ctx.stroke()
}

export function paintAll(canvas: HTMLCanvasElement, strokes: string[]) {
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  for (const stroke of visible(strokes)) paintStroke(ctx, stroke)
}
