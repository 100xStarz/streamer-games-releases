const LENGTH = 1200
const number = new Intl.NumberFormat('de-DE')
const seen = new WeakSet<Element>()

/** Lets a revealed number run up to its value, once per element. */
export function countUp(el: HTMLElement) {
  if (seen.has(el)) return
  seen.add(el)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const end = Number(el.dataset.count)
  const digits = (el.dataset.count!.split('.')[1] ?? '').length
  const start = performance.now()
  const step = () => {
    const t = Math.min(1, (performance.now() - start) / LENGTH)
    // The text node stays the same, so a redraw in between does no harm.
    el.firstChild!.nodeValue = number.format(Number((end * (1 - (1 - t) ** 4)).toFixed(digits)))
    if (t < 1 && el.isConnected) requestAnimationFrame(step)
  }
  step()
}
