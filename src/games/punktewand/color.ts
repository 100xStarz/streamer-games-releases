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
export function toOklab(color: number) {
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

function fromOklab(L: number, a: number, b: number) {
  const [l, m, s] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((x) => x ** 3) as [number, number, number]
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
}

/** The missing colour is shown as this grey in every picture, and everyone starts to mix at it. */
export const GREY = 0x808080
const LIGHTNESS = Array.from({ length: 256 }, (_, g) => toOklab(g * 0x10101)[0]!)

/**
 * Colours the missing area, RGBA in and out. The mask says in red how much of a pixel belongs to it, and in
 * green how light it is there. Light spots stay light and dark ones dark. art/color_pictures.py has the same formula.
 */
export function colorize(grey: Uint8ClampedArray, mask: Uint8ClampedArray, value: number, out: Uint8ClampedArray) {
  const [L, a, b] = toOklab(value) as [number, number, number]
  // How far the red, green and blue of the area are from its grey, for each of the 256 greys.
  const change = new Float32Array(256 * 3)
  for (let g = 0; g < 256; g++) {
    const by = LIGHTNESS[g]! - LIGHTNESS[GREY & 255]!
    const light = Math.max(0, Math.min(1, L + by))
    const colorful = Math.min(1, by < 0 ? light / (L || 1) : (1 - light) / (1 - L || 1))
    fromOklab(light, a * colorful, b * colorful).forEach((c, i) => (change[g * 3 + i] = (Math.max(0, Math.min(255, c)) - g) / 255))
  }
  out.set(grey)
  for (let i = 0; i < out.length; i += 4) {
    const part = mask[i]!
    if (!part) continue
    const g = mask[i + 1]! * 3
    out[i] = grey[i]! + part * change[g]!
    out[i + 1] = grey[i + 1]! + part * change[g + 1]!
    out[i + 2] = grey[i + 2]! + part * change[g + 2]!
  }
}
