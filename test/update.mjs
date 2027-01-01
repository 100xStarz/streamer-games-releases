// Installs a throwaway copy of the built app, updates it through the button and removes it again.
// It has its own name and id, so a real Streamer Games install is never touched. Usage: node test/update.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'

const NAME = 'streamer-games-update-test'
const ROOT = path.join(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'test-output')
const DIR = mkdtempSync(path.join(tmpdir(), 'couchrunde-update-'))
const HOME = path.join(process.env.LOCALAPPDATA, 'Programs', NAME)
const EXE = path.join(HOME, `${NAME}.exe`)
mkdirSync(OUT, { recursive: true })
assert.ok(!existsSync(HOME), `left over from an earlier run: ${HOME}`)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(what, check, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    const v = await check()
    if (v) return console.log(`ok   ${what}`), v
  }
  throw new Error(`timed out: ${what}`)
}

// The release server. It fails the first download, whole or in parts.
let broken = true
let checks = 0
const server = createServer((req, res) => {
  const file = path.join(DIR, '9.9.9', path.basename(decodeURIComponent(new URL(req.url, 'http://x').pathname)))
  if (file.endsWith('latest.yml')) checks++
  else if (broken) return res.writeHead(500).end()
  if (!existsSync(file)) return res.writeHead(404).end()
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${server.address().port}`

const build = (version) =>
  new Promise((done, fail) => {
    const config = path.join(DIR, `${version}.json`)
    writeFileSync(config, JSON.stringify({
      ...JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).build,
      appId: 'local.couchrunde.updatetest', productName: NAME, compression: 'store',
      extraMetadata: { name: NAME, productName: NAME, version },
      publish: { provider: 'generic', url }, directories: { output: path.join(DIR, version) },
    }))
    let log = ''
    const p = spawn(process.execPath, [path.join(ROOT, 'node_modules/electron-builder/cli.js'), '--win', '--publish', 'never', '--config', config], { cwd: ROOT })
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (log += d))
    p.on('close', (c) => (c ? fail(new Error(log)) : done()))
  })

const version = () => {
  try {
    return execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${EXE}').VersionInfo.ProductVersion`], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch { return '' }
}
const running = () => execFileSync('tasklist', ['/FI', `IMAGENAME eq ${NAME}.exe`]).toString().includes(NAME.slice(0, 20))

try {
  await Promise.all(['0.0.1', '9.9.9'].map(build))
  execFileSync(path.join(DIR, '0.0.1', 'Streamer-Games-Setup-0.0.1.exe'), ['/S'])
  await until('old version installed', () => version().startsWith('0.0.1'))

  spawn(EXE, ['--remote-debugging-port=9341'])
  let ws
  await until('old version opens', async () => {
    const page = (await fetch('http://127.0.0.1:9341/json').then((r) => r.json(), () => [])).find((p) => p.url.startsWith('app://'))
    return page && new Promise((r) => { ws = new WebSocket(page.webSocketDebuggerUrl); ws.onopen = () => r(true) })
  })
  let id = 0
  const send = (method, params) => new Promise((resolve) => {
    const mine = ++id
    ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id === mine) resolve(m.result) })
    ws.addEventListener('close', () => resolve(null))
    ws.send(JSON.stringify({ id: mine, method, params }))
  })
  const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true }))?.result.value
  const shot = async (name) => {
    for (const [width, height] of [[1280, 720], [2560, 1440]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      await sleep(300)
      writeFileSync(path.join(OUT, `update-${name}-${width}x${height}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
      assert.equal(await js(`[...document.querySelectorAll('#app *:not(.avatar *)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.top < -1) }).length`), 0, `${name} runs out of the window`)
    }
  }
  const label = () => js(`document.querySelector('[data-do=update]')?.innerText ?? ''`)
  const press = () => js(`document.querySelector('[data-do=update]').click()`)

  await until('the button names the new version', async () => (await label()) === 'Update auf 9.9.9')
  await until('it also pops up after the start', () => js(`!!document.querySelector('#update:popover-open')`))
  assert.equal(await js(`document.activeElement.id`), 'update', 'typing on must not press the button')
  await shot('popup')
  await js(`document.querySelector('#update [data-do=update]').click()`)
  await until('a failed download is reported and can be repeated', async () => (await js(`document.querySelector('#update').innerText`)).includes('Das Update hat nicht geklappt') && (await label()) === 'Update auf 9.9.9')
  await shot('failed')
  await js(`document.querySelector('#update .quiet').click()`)
  await until('"Später" closes it, the button on the start page stays', async () => !(await js(`!!document.querySelector('#update:popover-open')`)) && (await label()) === 'Update auf 9.9.9')
  await shot('ready')
  assert.ok(version().startsWith('0.0.1'))
  broken = false
  const before = checks
  await press()
  assert.equal(await js(`[...document.querySelectorAll('main form button')].every((b) => b.disabled)`), true, 'no lobby while the update loads')
  await until('new version installed', () => version().startsWith('9.9.9'), 120_000)
  await until('it started again by itself and looked for updates', () => checks > before && running())
  console.log('PASS update')
} finally {
  server.close()
  try { execFileSync('taskkill', ['/F', '/T', '/IM', `${NAME}.exe`], { stdio: 'ignore' }) } catch {}
  await sleep(1000)
  if (existsSync(HOME)) execFileSync(path.join(HOME, `Uninstall ${NAME}.exe`), ['/S'])
  // A cached download would hide a broken one in the next run.
  for (const left of [path.join(process.env.LOCALAPPDATA, `${NAME}-updater`), path.join(process.env.APPDATA, NAME), DIR]) rmSync(left, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
process.exit()
