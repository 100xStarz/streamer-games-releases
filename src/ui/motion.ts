const QUERY = '(prefers-reduced-motion: reduce)'
let forced = false

export const lessMotion = () => forced || matchMedia(QUERY).matches

/** Switches on every reduced-motion rule of the style sheets, also when Windows does not ask for it. */
export function forceLessMotion(on: boolean) {
  forced = on
  for (const sheet of document.styleSheets)
    for (const rule of sheet.cssRules)
      if (rule instanceof CSSMediaRule && (rule.media.mediaText === QUERY || rule.media.mediaText === 'all')) rule.media.mediaText = on ? 'all' : QUERY
}
