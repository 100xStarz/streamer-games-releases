/** Handwriting for the tests: every letter as lines on a grid of 4 by 6, from the upper left corner. */
const LETTERS: Record<string, string> = {
  A: '06 20 46,14 34', B: '00 06 36 45 44 33 03,33 42 41 30 00', C: '41 30 10 01 05 16 36 45', D: '00 06 26 44 42 20 00', E: '40 00 06 46,03 33', F: '40 00 06,03 33', G: '41 30 10 01 05 16 36 45 43 23', H: '00 06,40 46,03 43', I: '20 26',
  J: '40 45 36 16 05', K: '00 06,40 03 46', L: '00 06 46', M: '06 00 23 40 46', N: '06 00 46 40', O: '20 01 05 26 45 41 20', P: '06 00 30 41 42 33 03', Q: '20 01 05 26 45 41 20,34 47', R: '06 00 30 41 42 33 03,23 46', S: '41 30 10 01 02 13 33 44 45 36 16 05',
  T: '00 40,20 26', U: '00 05 16 36 45 40', V: '00 26 40', W: '00 16 23 36 40', X: '00 46,40 06', Y: '00 23 40,23 26', Z: '00 40 06 46', 0: '20 01 05 26 45 41 20,40 06', 1: '02 20 26', 2: '01 10 30 41 42 06 46', 3: '00 40 23 44 45 36 16 05', 4: '30 04 44,32 36', 5: '40 00 02 32 43 45 36 06',
  6: '40 12 04 16 36 45 43 33 04', 7: '00 40 16,13 33', 8: '20 01 12 33 45 26 05 13 31 20', 9: '43 13 01 10 30 41 43 36', '-': '03 43', '+': '03 43,21 25', '=': '02 42,04 44', ',': '25 17', '.': '25 26', '·': '23 24', '²': '00 20 21 02 22', Ä: '06 20 46,14 34,0. 1.,3. 4.', Ö: '20 01 05 26 45 41 20,0. 1.,3. 4.', Ü: '00 05 16 36 45 40,0. 1.,3. 4.',
}
const at = (c: string) => (c === '.' ? -1.2 : Number(c))

/** The lines of a text as points, `size` high and a little uneven, like written with a mouse. */
export function write(text: string, x: number, y: number, size: number, seed = 1) {
  const wobble = (i: number) => Math.sin(i * 12.9898 + seed * 78.233) * size * 0.035
  const u = size / 6
  let i = 0
  return [...text.toUpperCase()].flatMap((letter, n) => (LETTERS[letter] ?? '').split(',').filter(Boolean).map((line) => {
    const corners = line.split(' ').map((p) => [x + n * size * 0.86 + at(p[0]!) * u + wobble(++i), y + at(p[1]!) * u + wobble(++i) + wobble(n * 7)] as const)
    // Many points, as a mouse sends them.
    return corners.flatMap(([a, b], k) => {
      const [c, d] = corners[k + 1] ?? [a, b]
      return [0, 0.25, 0.5, 0.75].slice(0, corners[k + 1] ? 4 : 1).map((t) => [a + (c - a) * t, b + (d - b) * t] as [number, number])
    })
  }))
}
