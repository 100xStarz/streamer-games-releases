// Draws icon.png and icon.ico from the two SVG files: electron build/icon.mjs
import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const at = (file) => path.join(import.meta.dirname, file)
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false })
  await w.loadURL('about:blank')
  const draw = async (file, size) => Buffer.from(await w.webContents.executeJavaScript(`(async () => {
    const image = new Image()
    image.src = 'data:image/svg+xml;base64,${Buffer.from(readFileSync(at(file), 'utf8').replace('<svg ', '<svg width="1024" height="1024" ')).toString('base64')}'
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: ${size}, height: ${size} })
    const c = canvas.getContext('2d')
    c.imageSmoothingQuality = 'high'
    c.drawImage(image, 0, 0, ${size}, ${size})
    return canvas.toDataURL().split(',')[1]
  })()`), 'base64')
  writeFileSync(at('icon.png'), await draw('icon.svg', 512))
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
  // Small sizes have a drawing of their own, with less detail.
  const images = []
  for (const s of sizes) images.push(await draw(s < 48 ? 'icon-small.svg' : 'icon.svg', s))
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  let offset = head.length
  for (const [i, s] of sizes.entries()) {
    const e = 6 + 16 * i
    head.writeUInt8(s & 255, e) // 0 means 256
    head.writeUInt8(s & 255, e + 1)
    head.writeUInt16LE(1, e + 4)
    head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(images[i].length, e + 8)
    head.writeUInt32LE(offset, e + 12)
    offset += images[i].length
  }
  writeFileSync(at('icon.ico'), Buffer.concat([head, ...images]))
  app.exit(0)
})
