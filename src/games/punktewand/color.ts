/** Colours travel as one number, 0xRRGGBB. */
export const isColor = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 0xffffff
export const toHex = (n: number) => `#${n.toString(16).padStart(6, '0').toUpperCase()}`
export const fromHex = (hex: string) => parseInt(hex.slice(1), 16)

/** Hue, saturation and brightness from 0 to 1, as on the picker. */
export function fromHsv(h: number, s: number, v: number) {
  const channel = (n: number) => {
    const k = (n + h * 6) % 6
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))))
  }
  return channel(5) * 0x10000 + channel(3) * 0x100 + channel(1)
}

export function toHsv(color: number) {
  const [r, g, b] = [color >> 16, (color >> 8) & 255, color & 255].map((c) => c / 255) as [number, number, number]
  const v = Math.max(r, g, b)
  const span = v - Math.min(r, g, b)
  const h = !span ? 0 : v === r ? ((g - b) / span + 6) % 6 : v === g ? (b - r) / span + 2 : (r - g) / span + 4
  return { h: h / 6, s: v && span / v, v }
}

/** Björn Ottosson's Oklab: equal distances in it look about equally far apart. */
function toOklab(color: number) {
  const [r, g, b] = [color >> 16, (color >> 8) & 255, color & 255].map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** Rounded to 3 decimals, so what looks the same also counts the same. */
export function distance(a: number, b: number) {
  const to = toOklab(b)
  return Math.round(Math.hypot(...toOklab(a).map((x, i) => x - to[i]!)) * 1000) / 1000
}

/** In percent. Half of the way from black to white is already nothing alike. */
export const matchOf = (d: number) => Math.max(0, Math.round(100 - d * 200))
