// Starts the packaged app as separate Windows processes, with no Node on PATH, and plays host and guests.
// Usage: node test/packaged.mjs [folder with Streamer Games.exe]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import lines from '../src/games/werwoelfe/lines.json' with { type: 'json' }

const exe = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../release/win-unpacked'), 'Streamer Games.exe')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const apps = []

async function start(port) {
  const profile = mkdtempSync(path.join(tmpdir(), 'couchrunde-pack-'))
  const { SystemRoot, TEMP, APPDATA, LOCALAPPDATA, USERPROFILE } = process.env
  apps.push(spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`], {
    env: { SystemRoot, TEMP, APPDATA, LOCALAPPDATA, USERPROFILE, PATH: `${SystemRoot}\\System32` },
  }))
  for (let i = 0; i < 60; i++) {
    const pages = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => [])
    const page = pages.find((p) => p.url.startsWith('app://couchrunde'))
    if (page) {
      const ws = new WebSocket(page.webSocketDebuggerUrl)
      await new Promise((r) => (ws.onopen = r))
      let id = 0
      return (expression) =>
        new Promise((resolve) => {
          const mine = ++id
          ws.addEventListener('message', (e) => {
            const m = JSON.parse(e.data)
            if (m.id === mine) resolve(m.result.result.value)
          })
          ws.send(JSON.stringify({ id: mine, method: 'Runtime.evaluate', params: { expression, awaitPromise: true } }))
        })
    }
    await sleep(250)
  }
  throw new Error('the packaged app did not open its page')
}
const until = async (check) => {
  for (let i = 0; i < 100; i++) {
    const v = await check()
    if (v) return v
    await sleep(200)
  }
  throw new Error(`timed out: ${check}`)
}
const fill = (sel, v) => `(() => { const i = document.querySelector('${sel}'); i.value = '${v}'; i.dispatchEvent(new Event('input', { bubbles: true })) })()`

try {
  const [host, guest] = await Promise.all([start(9331), start(9332)])
  // The tag goes to the lobby when somebody joins, and no person is as fast as this script.
  for (const page of [host, guest]) await until(() => page(`!!document.querySelector('.mytag')`))
  await host(fill('#name', 'Jörg'))
  await host(`document.querySelector('[data-form=create] button').click()`)
  const code = await until(() => host(`document.querySelector('output.code')?.textContent`))
  await guest(fill('#name', 'Änne'))
  await guest(fill('#code', code))
  await guest(`document.querySelector('[data-form=join] button').click()`)
  await until(() => host(`document.querySelectorAll('.crowd li').length === 2`))
  await host(`document.querySelector('button.cover').click()`)
  await until(() => host(`document.querySelectorAll('.tile').length === 2`))
  await until(() => guest(`document.querySelectorAll('.tile').length === 2`))
  const names = (page) => page(`[...document.querySelectorAll('.tile strong')].map((e) => e.textContent).join()`)
  assert.equal(await names(host), 'Jörg,Änne')
  assert.equal(await names(guest), 'Jörg,Änne')
  assert.equal(await guest(`document.fonts.check('20px "Big Shoulders Variable"')`), true)

  // Keys, tags and the friends connection work in the packaged app too.
  await until(() => guest(`!!document.querySelector('.tile [data-do=add-friend]:not(:disabled)')`))
  await guest(`document.querySelector('.tile [data-do=add-friend]').click()`)
  await until(() => host(`!!document.querySelector('#friends [data-do=request-yes]')`))
  await host(`document.querySelector('#friends [data-do=request-yes]').click()`)
  await until(() => guest(`document.querySelector('#friends .is-here strong')?.textContent === 'Jörg'`))
  console.log('ok   two people in the packaged app are friends')

  // Werwölfe with five people: the packaged voice files load, decode and play.
  const more = await Promise.all([9333, 9334, 9335].map(start))
  for (const [i, page] of more.entries()) {
    await until(() => page(`!!document.querySelector('#name')`))
    await page(`document.querySelector('[name=hidden]').click()`)
    await page(fill('#name', ['Cem', 'Dora', 'Emil'][i]))
    await page(fill('#code', code))
    await page(`document.querySelector('[data-form=join] button').click()`)
  }
  await until(() => host(`document.querySelectorAll('.tile').length === 5`))
  await guest(`{ window.voices = []; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { voices.push(this.buffer.duration * 1000); return start.apply(this, a) } }`)
  await host(`document.querySelector('[data-do=browse]').click()`)
  await until(() => host(`!!document.querySelector('button.cover[data-id=werwoelfe]')`))
  await host(`document.querySelector('button.cover[data-id=werwoelfe]').click()`)
  await until(() => host(`!!document.querySelector('[data-do=start]')`))
  await host(`document.querySelector('[data-do=start]').click()`)
  const heard = await until(() => guest(`voices[0]`))
  assert.ok(Math.abs(heard - lines[0].ms) < 100, `the first voice lasts ${heard} ms`)
  console.log(`ok   a guest hears "${lines[0].id}" (${Math.round(heard)} ms)`)
  console.log('PASS packaged app: separate processes, one lobby, and a voice')
} finally {
  for (const a of apps) a.kill()
}
