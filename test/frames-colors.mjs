// Frame times of a colour round while all ten pictures change in every frame, the worst case of the director.
// Usage: npm run style first, then electron test/frames-colors.mjs
import { app, BrowserWindow } from 'electron'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'couchrunde-e2e-')))
app.whenReady().then(async () => {
  const w = new BrowserWindow({ useContentSize: true, width: 1280, height: 720, webPreferences: { backgroundThrottling: false } })
  await w.loadFile(path.join(import.meta.dirname, '../test-output/style-build/index.html'), { hash: 'color-director-tall,10' })
  const result = await w.webContents.executeJavaScript(`(async () => {
    await new Promise((r) => setTimeout(r, 1500))
    const frames = [], work = []
    let last = await new Promise(requestAnimationFrame)
    for (let n = 0; n < 600; n++) {
      const from = performance.now()
      document.querySelectorAll('.round canvas').forEach((c, i) => { c.dataset.paint = (n * 7919 + i * 104729) % 0x1000000 })
      repaint()
      work.push(performance.now() - from)
      const now = await new Promise(requestAnimationFrame)
      frames.push(now - last)
      last = now
    }
    const at = (list, p) => list.toSorted((a, b) => a - b)[Math.floor(list.length * p)].toFixed(1)
    return 'pictures ' + document.querySelectorAll('.round canvas').length + ', painting ' + at(work, 0.5) + ' ms, 99 % ' + at(work, 0.99) + ' ms; frame ' + at(frames, 0.5) + ' ms, 99 % ' + at(frames, 0.99) + ' ms'
  })()`)
  console.log(result)
  app.exit(0)
})
