// Looks at the pixels of every bundled colour task, in a hidden window because Node cannot read WebP.
// Usage: electron test/check-colors.mjs
import { app, BrowserWindow } from 'electron'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { colorize, distance, fromHex, toOklab } from '../src/games/punktewand/color.ts'
import { bundled } from './webp.ts'

app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'couchrunde-e2e-')))
app.commandLine.appendSwitch('disable-gpu')
app.on('window-all-closed', () => {})

const problems = []
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false })
  await w.loadURL('data:text/html,<p>')
  const pixels = async (data) => {
    const text = await w.webContents.executeJavaScript(`(async () => {
      const bytes = Uint8Array.from(atob('${data}'), (c) => c.charCodeAt(0))
      const b = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { colorSpaceConversion: 'none' })
      const g = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })
      g.drawImage(b, 0, 0)
      const d = g.getImageData(0, 0, b.width, b.height).data
      let s = ''
      for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768))
      return btoa(s)
    })()`)
    return new Uint8ClampedArray(Buffer.from(text, 'base64'))
  }
  for (const task of bundled) {
    const [grey, mask, full] = await Promise.all([task.grey, task.mask, task.full].map(pixels))
    const target = fromHex(task.target)
    const [width] = task.size
    // Pictures repeat the same few colours, so each one is measured once.
    const known = new Map()
    const far = (a, b) => {
      const key = a * 0x1000000 + b
      if (!known.has(key)) known.set(key, distance(a, b))
      return known.get(key)
    }
    // A darker or lighter tone of the missing colour gives it away too: the same hue within 12 degrees.
    const hue = (c) => { const [, a, b] = toOklab(c); return [Math.hypot(a, b), Math.atan2(b, a)] }
    const tones = new Map()
    const tone = (c) => {
      if (!tones.has(c)) {
        const [strong, angle] = hue(c)
        const turn = Math.abs(angle - hue(target)[1])
        tones.set(c, strong > 0.04 && Math.min(turn, 2 * Math.PI - turn) < Math.PI / 15)
      }
      return tones.get(c)
    }
    const at = (d, i) => (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2]
    const colored = new Uint8ClampedArray(grey.length)
    colorize(grey, mask, target, colored)
    let sum = 0
    let area = 0
    const near = new Uint8Array(grey.length / 4)
    for (let i = 0; i < near.length; i++) {
      if (mask[i * 4] === 255) {
        area++
        sum += far(at(colored, i), at(full, i))
        const [r, g, b] = grey.subarray(i * 4, i * 4 + 3)
        // 12 is what lossy compression may add to a grey.
        if (Math.max(r, g, b) - Math.min(r, g, b) > 12) near[i] = 2
      }
      if (far(at(grey, i), target) < 0.1 || tone(at(grey, i))) near[i] = 1
    }
    const spots = near.filter((v, i) => v === 1 && near[i + 1] === 1 && near[i + width] === 1 && near[i + width + 1] === 1).length
    if (!area || sum / area > 0.03) problems.push(`${task.id}: coloured with its target it is ${(sum / area).toFixed(3)} away from the full picture`)
    if (spots) problems.push(`${task.id}: ${spots} spots of the greyed picture still show the target`)
    if (near.includes(2)) problems.push(`${task.id}: ${near.filter((v) => v === 2).length} pixels of the missing area are not grey`)
    // The check itself has to find a trace: the full picture is one.
    if (!Array.from({ length: near.length }, (_, i) => far(at(full, i), target) < 0.1).includes(true)) problems.push(`${task.id}: the full picture does not show the target`)
  }
  console.log(problems.length ? problems.join('\n') : `PASS the pixels of ${bundled.length} bundled colour tasks`)
  app.exit(problems.length ? 1 : 0)
})
