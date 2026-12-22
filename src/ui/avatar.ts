import type { Look } from '../net/protocol.ts'
import { html } from './dom.ts'
import type { Html } from './dom.ts'

// Everything is drawn on 100x100 with the light from the upper left. The player's colour is currentColor.
const INK = '#141a28'

/** A shape in one colour with the shared light and shadow on top. */
const solid = (d: string, fill = 'currentColor') => html`<path d="${d}" fill="${fill}"/><path d="${d}" fill="url(#av-shade)"/>`
const flat = (d: string, fill: string, opacity = 1) => html`<path d="${d}" fill="${fill}" fill-opacity="${opacity}"/>`
const line = (d: string, color: string, width = 3) =>
  html`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
const mirrored = (part: Html) => html`${part}<g transform="matrix(-1 0 0 1 100 0)">${part}</g>`

const HEAD = 'M50 21C73 21 85 36 85 55C85 75 70 87 50 87S15 75 15 55C15 36 27 21 50 21Z'
// Reaches below the picture, so the shoulders never end in mid-air.
const BODY = 'M10 140V104C10 87 27 79 50 79S90 87 90 104V140Z'
const NOSE = 'M44.500 59C44.500 56.500 55.500 56.500 55.500 59C55.500 61.500 52 64 50 64S44.500 61.500 44.500 59Z'
const PALE = '#fff3e4'

interface Figure {
  name: string
  back?: Html
  body?: string
  head: string
  front: Html
  /** How far the eyes sit above the usual height. */
  up?: number
  ink?: string
}

const figures: Figure[] = [
  {
    name: 'Katze',
    back: mirrored(html`${solid('M18 47C14 30 14 14 19 11C24 9 38 19 46 27Z')}${flat('M22 36C20 26 20 19 22 18C25 17 32 23 37 28Z', '#ffb3a8', 0.75)}`),
    head: HEAD,
    front: html`${flat('M50 58C60 56 68 62 67 70C66 78 58 81 50 81S34 78 33 70C32 62 40 56 50 58Z', PALE, 0.9)}${flat(NOSE, '#e2707a')}
      ${mirrored(line('M29 65 17 62M29 70 18 72', '#ffffff', 1.4))}${flat('M46 21H54L52 33H48ZM36 23 42 22 42 31 40 31ZM64 23 58 22 58 31 60 31Z', INK, 0.28)}`,
  },
  {
    name: 'Fuchs',
    back: mirrored(html`${solid('M17 50C9 31 8 11 13 7C19 4 38 17 46 27Z')}${flat('M10.500 22C9.500 13 10.500 8 13 7C16 5.500 23 9 29 13.500Z', INK, 0.75)}`),
    head: 'M50 22C74 22 88 36 87 52C86 66 66 88 50 88S14 66 13 52C12 36 26 22 50 22Z',
    front: html`${mirrored(flat('M13 53C24 50 40 57 50 66V88C34 88 14 67 13 53Z', PALE))}${flat('M43.500 62C43.500 59 56.500 59 56.500 62C56.500 65 52.500 68 50 68S43.500 65 43.500 62Z', INK)}`,
  },
  {
    name: 'Bär',
    back: mirrored(html`${solid('M23 15A13 13 0 1 1 22.900 15Z')}${flat('M23 20A7 7 0 1 1 22.900 20Z', PALE, 0.55)}`),
    head: HEAD,
    front: html`${solid('M50 55C63 55 69 62 69 69C69 78 60 83 50 83S31 78 31 69C31 62 37 55 50 55Z', PALE)}${flat('M43 60C43 56.500 57 56.500 57 60C57 63.500 53 66 50 66S43 63.500 43 60Z', INK)}`,
  },
  {
    name: 'Hase',
    back: mirrored(html`${solid('M29 33C20 20 20 -2 29 -3C39 -4 45 16 44 30Z')}${flat('M32 27C26 17 26 4 30 4C35 4 39 16 39 26Z', '#ffb3b8', 0.75)}`),
    head: 'M50 24C72 24 84 38 84 57C84 76 70 87 50 87S16 76 16 57C16 38 28 24 50 24Z',
    front: html`${mirrored(html`<ellipse cx="41" cy="71" rx="11" ry="9.500" fill="${PALE}"/><circle cx="24" cy="67" r="5" fill="#ff8f9a" fill-opacity=".5"/>`)}${flat(NOSE, '#e2707a')}`,
  },
  {
    name: 'Frosch',
    back: mirrored(solid('M33 21A15 15 0 1 1 32.900 21Z')),
    head: 'M50 33C76 33 90 45 90 60C90 77 72 87 50 87S10 77 10 60C10 45 24 33 50 33Z',
    front: html`${mirrored(html`<ellipse cx="34" cy="37" rx="10.500" ry="11" fill="#fdfcf4"/>`)}${flat('M50 86C34 86 22 80 17 73C27 77 38 78 50 78S73 77 83 73C78 80 66 86 50 86Z', '#ffffff', 0.35)}${mirrored(flat('M45.500 55A1.500 2 0 1 1 45.400 55Z', INK, 0.6))}`,
    up: 15,
  },
  {
    name: 'Stier',
    back: mirrored(html`${solid('M27 32C18 25 14 14 17 6C24 10 34 16 39 25Z', '#ffe2ae')}${solid('M20 50C10 46 4 38 3 30C12 31 21 36 26 42Z')}`),
    head: 'M50 21C71 21 82 33 82 48C82 56 86 61 86 68C86 80 70 88 50 88S14 80 14 68C14 61 18 56 18 48C18 33 29 21 50 21Z',
    front: html`${flat('M50 61C66 61 78 63 78 70C78 79 65 84 50 84S22 79 22 70C22 63 34 61 50 61Z', '#ffe2ae', 0.8)}${mirrored(flat('M42 63A2 2.500 0 1 1 41.900 63Z', INK, 0.7))}${solid('M36 24C38 14 62 14 64 24C64 33 57 31 55 36C53 32 51 38 48 35C46 31 36 34 36 24Z')}`,
  },
  {
    name: 'Roboter',
    back: html`${line('M50 22V10', '#c9d6e2', 3.500)}<circle cx="50" cy="8" r="5" fill="currentColor"/><circle cx="50" cy="8" r="5" fill="url(#av-shade)"/>${mirrored(solid('M8 45H18V67H8C6 67 5 65 5 63V49C5 47 6 45 8 45Z', '#a9b8c8'))}`,
    head: 'M32 21H68C79 21 86 28 86 39V69C86 80 79 87 68 87H32C21 87 14 80 14 69V39C14 28 21 21 32 21Z',
    front: html`${flat('M34 33H66C74 33 78 37 78 44V67C78 74 74 78 66 78H34C26 78 22 74 22 67V44C22 37 26 33 34 33Z', '#101827')}${flat('M34 33H66C74 33 78 37 78 44V46C62 42 40 44 22 55V44C22 37 26 33 34 33Z', '#ffffff', 0.09)}`,
    ink: '#d5f6ff',
  },
  {
    name: 'Geist',
    head: 'M50 13C74 13 86 31 86 53V93C86 101 77 101 74 95C71 89 65 89 62 95C59 101 53 101 50 95C47 89 41 89 38 95C35 101 29 101 26 95C23 89 14 101 14 93V53C14 31 26 13 50 13Z',
    body: '',
    front: mirrored(html`<ellipse cx="25" cy="65" rx="6" ry="3.800" fill="#ff8f9a" fill-opacity=".55"/>`),
  },
]

const eye = (ink: string, r = 1) => html`<ellipse cx="35" cy="50" rx="${4.8 * r}" ry="${6 * r}" fill="${ink}"/><circle cx="33.300" cy="47.500" r="${1.7 * r}" fill="${ink === INK ? '#fff' : '#101827'}"/>`
const eyes = (ink: string, r?: number) => html`${eye(ink, r)}<g transform="translate(30 0)">${eye(ink, r)}</g>`

/** Eyes move with the figure, the mouth does not. */
const moods: { name: string; eyes(ink: string): Html; mouth(ink: string): Html }[] = [
  { name: 'Fröhlich', eyes, mouth: (ink) => line('M41 70C44 75.500 56 75.500 59 70', ink) },
  {
    name: 'Lachend',
    eyes: (ink) => mirrored(line('M29.500 52C31 45.500 39 45.500 40.500 52', ink, 3.400)),
    mouth: () => html`${flat('M38 68.500C45 70 55 70 62 68.500C61 77 56 81 50 81S39 77 38 68.500Z', '#5a1426')}${flat('M43.500 78C46 75 54 75 56.500 78C54.500 80 52.500 81 50 81S45.500 80 43.500 78Z', '#ff7d86')}`,
  },
  {
    name: 'Frech',
    eyes: (ink) => html`${eye(ink)}${line('M59.500 51C62 47.500 68 47.500 70.500 51', ink, 3.400)}`,
    mouth: (ink) => html`${flat('M50 73.500H59C60 81 57 84 54.500 84S49 81 50 73.500Z', '#ff7d86')}${line('M40 71C46 74.500 55 74.500 61 70', ink)}`,
  },
  { name: 'Staunend', eyes: (ink) => html`${eyes(ink, 1.2)}${mirrored(line('M29 38C32 35.500 38 35.500 41 38', ink, 2.400))}`, mouth: () => html`<ellipse cx="50" cy="74" rx="5" ry="6.500" fill="#5a1426"/>` },
  {
    name: 'Müde',
    eyes: (ink) => mirrored(html`${flat('M29.500 50H40.500C40.500 54 38.500 56.500 35 56.500S29.500 54 29.500 50Z', ink)}${line('M28.500 49.500H41.500', ink, 2.800)}`),
    mouth: (ink) => line('M44 73H56', ink),
  },
  { name: 'Grimmig', eyes: (ink) => html`${eyes(ink, 0.92)}${mirrored(line('M27.500 39 41 44', ink, 3.600))}`, mouth: (ink) => line('M42 75C45 70.500 55 70.500 58 75', ink) },
]

/** `rise`: how much of the figure's eye height it goes along with. */
const extras: { name: string; draw: Html; rise?: number }[] = [
  { name: 'Ohne', draw: html`` },
  {
    name: 'Kopfhörer',
    draw: html`${line('M13 53C11 6 89 6 87 53', '#e8eef5', 6)}${line('M16 42C20 14 80 14 84 42', '#8496ab', 1.200)}${mirrored(html`${solid('M11 42C17 40 21 43 21 48V65C21 70 17 73 11 71C6 69 4 64 4 57S6 44 11 42Z', '#2b3447')}${flat('M9 49C11 48 13 49 13 52V61C13 64 11 65 9 64C7.500 63 7 60 7 57S7.500 50 9 49Z', '#63d8ff')}`)}`,
  },
  {
    name: 'Brille',
    rise: 1,
    draw: html`${mirrored(html`<circle cx="34.500" cy="50" r="12" fill="#dff4ff" fill-opacity=".22" stroke="#20283a" stroke-width="3.600"/>${line('M22.500 48 15 45', '#20283a', 3.600)}`)}${line('M46 48C48 46 52 46 54 48', '#20283a', 3.600)}${line('M27 46 32 41M57 46 62 41', '#fff', 1.800)}`,
  },
  {
    name: 'Sonnenbrille',
    rise: 1,
    draw: html`${solid('M17 41C30 38 44 40 50 43C56 40 70 38 83 41C84 53 78 62 67 62C58 62 54 56 52 50H48C46 56 42 62 33 62C22 62 16 53 17 41Z', '#161c2b')}${flat('M22 44 34 43 25 55C22 52 22 48 22 44ZM58 45 68 43 61 55C59 52 58 49 58 45Z', '#8fe3ff', 0.55)}`,
  },
  {
    name: 'Krone',
    draw: html`${solid('M29 27 25 4 38 14 50 -1 62 14 75 4 71 27C64 30 36 30 29 27Z', '#ffc83d')}${flat('M29 27 28 21C36 24 64 24 72 21L71 27C64 30 36 30 29 27Z', '#b87309', 0.5)}<circle cx="50" cy="16" r="3.600" fill="#ff5470"/><circle cx="35" cy="19" r="2.400" fill="#63d8ff"/><circle cx="65" cy="19" r="2.400" fill="#63d8ff"/>`,
  },
  {
    name: 'Wollmütze',
    rise: 0.7,
    draw: html`<circle cx="50" cy="4" r="7" fill="#f2f5f9"/><circle cx="50" cy="4" r="7" fill="url(#av-shade)"/>${solid('M17 34C17 15 32 7 50 7S83 15 83 34Z', '#ef5a4c')}${line('M35 11C31 17 29 24 29 30M50 8V30M65 11C69 17 71 24 71 30', '#b23a30', 1.500)}${solid('M17 27C28 23 72 23 83 27C86 28 87 38 83 39C70 35 30 35 17 39C13 38 14 28 17 27Z', '#f2f5f9')}`,
  },
  {
    name: 'Kappe',
    rise: 0.7,
    draw: html`${solid('M18 33C18 15 32 7 50 7S82 15 82 33C70 29 30 29 18 33Z', '#2f3b55')}${solid('M17 33C30 27 70 27 83 33C93 36 97 41 94 43C78 36 34 34 17 38C14 37 14 34 17 33Z', '#63d8ff')}<circle cx="50" cy="7.500" r="2.600" fill="#63d8ff"/>${flat('M45 14 57 20.500 45 27Z', '#fff')}`,
  },
  {
    name: 'Partyhut',
    draw: html`${solid('M32 28 50 -8 68 28C60 32 40 32 32 28Z', '#ff5f8a')}${flat('M36.500 19 42 8C48 11 53 12 60 12L63.500 19C54 22 45 22 36.500 19Z', '#ffd75e')}<circle cx="50" cy="-7" r="5" fill="#fff"/><circle cx="50" cy="-7" r="5" fill="url(#av-shade)"/>`,
  },
  {
    name: 'Fliege',
    draw: html`${mirrored(solid('M50 92C43 84 33 82 30 85C27 88 27 99 30 101C33 103 43 100 50 94Z', '#ff5470'))}${solid('M46 87H54C56 87 57 89 57 93S56 98 54 98H46C44 98 43 97 43 93S44 87 46 87Z', '#d42f50')}`,
  },
]

export const FIGURE_NAMES = figures.map((f) => f.name)
export const MOOD_NAMES = moods.map((m) => m.name)
export const EXTRA_NAMES = extras.map((e) => e.name)

/** The colour comes from the c0 to c9 class around it. */
export function avatar({ figure, mood, extra }: Omit<Look, 'color'>) {
  const f = figures[figure]!
  const m = moods[mood]!
  const e = extras[extra]!
  const ink = f.ink ?? INK
  const lift = (part: Html, rise = 1) => html`<g transform="translate(0 ${-(f.up ?? 0) * rise})">${part}</g>`
  return html`<svg class="avatar" viewBox="0 -14 100 116" aria-hidden="true">
    <defs><radialGradient id="av-shade" cx=".34" cy=".2" r=".95"><stop stop-color="#fff" stop-opacity=".42"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".62" stop-opacity=".04"/><stop offset="1" stop-opacity=".46"/></radialGradient></defs>
    ${f.body !== '' && html`${solid(BODY)}${flat(BODY, '#0b1322', 0.42)}`}
    ${f.back}${solid(f.head)}${f.front}
    ${lift(m.eyes(ink))}${m.mouth(ink)}
    ${lift(e.draw, e.rise ?? 0)}
  </svg>`
}
