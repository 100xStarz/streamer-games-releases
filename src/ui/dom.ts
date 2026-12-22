class Html {
  readonly text: string
  constructor(text: string) {
    this.text = text
  }
}
export type { Html }

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

const toText = (v: unknown): string =>
  v instanceof Html
    ? v.text
    : Array.isArray(v)
      ? v.map(toText).join('')
      : v === null || v === undefined || v === false
        ? ''
        : String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]!)

/** Markup template. Escapes every value that is not itself html`...`, so player names stay text. */
export const html = (parts: TemplateStringsArray, ...values: unknown[]) =>
  new Html(parts.reduce((all, part, i) => all + toText(values[i - 1]) + part))

/** Updates the page in place, so videos, focus, typed text and running transitions survive. */
export function render(root: Element, markup: Html) {
  const t = document.createElement('template')
  t.innerHTML = markup.text
  patch(root, t.content)
}

const keyOf = (n: Node) => (n instanceof Element ? n.getAttribute('data-key') : null)

function patch(from: Node, to: Node) {
  const keyed = new Map([...from.childNodes].map((n) => [keyOf(n), n]))
  let cur = from.firstChild
  for (const want of [...to.childNodes]) {
    const key = keyOf(want)
    const have = key ? keyed.get(key) : cur && !keyOf(cur) && cur.nodeName === want.nodeName ? cur : undefined
    if (!have) {
      from.insertBefore(want, cur)
      continue
    }
    if (have === cur) cur = cur.nextSibling
    else from.insertBefore(have, cur)
    if (have instanceof Element && want instanceof Element) {
      for (const { name } of [...have.attributes]) if (!want.hasAttribute(name)) have.removeAttribute(name)
      for (const { name, value } of want.attributes) if (have.getAttribute(name) !== value) have.setAttribute(name, value)
      patch(have, want)
    } else if (have.nodeValue !== want.nodeValue) have.nodeValue = want.nodeValue
  }
  while (cur) {
    const next = cur.nextSibling
    cur.remove()
    cur = next
  }
}
