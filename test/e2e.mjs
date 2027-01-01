// Drives the real built app through the real PeerJS broker, with Chromium's fake camera.
// Usage: electron test/e2e.mjs lobby|ten|game|crews|hearts|wolves|higher|waves|words|steep|school|ink|settings|friends|relay|frames
import { app, BrowserWindow, net, screen, session } from 'electron'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { write } from './style/hand.ts'

const scenario = process.argv.find((a) => ['ten', 'game', 'crews', 'hearts', 'wolves', 'higher', 'waves', 'words', 'steep', 'school', 'ink', 'settings', 'friends', 'relay', 'frames'].includes(a)) ?? 'lobby'
const OUT = path.join(import.meta.dirname, '../test-output')
mkdirSync(OUT, { recursive: true })
app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'couchrunde-e2e-')))
// The host's private pictures: one that takes the place of the bundled 100, one that is broken.
const documents = mkdtempSync(path.join(tmpdir(), 'couchrunde-docs-'))
app.setPath('documents', documents)
const own = path.join(documents, 'Streamer Games Bilder/Wohnzimmer')
mkdirSync(own, { recursive: true })
writeFileSync(path.join(own, '100 Testserie.webp'), readFileSync(path.join(import.meta.dirname, '../src/games/punktewand/images/bild-003.webp')))
writeFileSync(path.join(own, '400 Kaputt.jpg'), 'kein Bild')
// With FARBTREFFER=<the real private folder> the colour rounds use a copy of its pictures. Without it they are the bundled ones.
if (process.env.FARBTREFFER) cpSync(process.env.FARBTREFFER, path.join(documents, 'Streamer Games Bilder/Farbtreffer'), { recursive: true, filter: (f) => !f.includes('Originale') })
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
// Chromium's fake camera crashes the capture service when the GPU is on.
if (!['frames', 'ink'].includes(scenario)) app.commandLine.appendSwitch('disable-gpu')
// A hidden window never plays the scroll animation, so wheel and keys have to scroll at once.
app.commandLine.appendSwitch('disable-smooth-scrolling')
app.on('browser-window-created', (_e, w) => w.hide())
const first = new Promise((r) => app.once('browser-window-created', (_e, w) => r(w)))

// Everyone else appears offline, so the public broker has no more to do than before.
if (scenario !== 'friends') {
  const offline = path.join(documents, 'offline.cjs')
  writeFileSync(offline, "localStorage.friends ??= 'off'")
  void app.whenReady().then(() => session.defaultSession.registerPreloadScript({ type: 'frame', filePath: offline }))
}

const { createWindow } = await import('../dist-main/main.js')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const js = (w, code) => w.webContents.executeJavaScript(code, true)
const ready = (w) => (w.webContents.isLoading() ? new Promise((r) => w.webContents.once('did-finish-load', r)) : null)
const click = (w, sel) => js(w, `document.querySelector(${JSON.stringify(sel)}).click()`)
const text = (w) => js(w, 'document.body.innerText')

const seatOf = (tiles, name) => tiles.find(([, t]) => t.includes(name))[0]

async function until(what, check, ms = 30_000) {
  const start = Date.now()
  while (Date.now() - start < ms) {
    if (await check()) return console.log(`ok   ${what} (${((Date.now() - start) / 1000).toFixed(1)} s)`)
    await sleep(150)
  }
  console.log(`FAIL waiting for: ${what}`)
  for (const w of BrowserWindow.getAllWindows().slice(0, 2)) console.log(await Promise.all(BrowserWindow.getAllWindows().map(playing)), await js(w, `JSON.stringify([...document.querySelectorAll('video')].map((v) => [v.dataset.player, v.videoWidth, v.paused, v.currentTime, v.srcObject?.active, document.visibilityState]))`), '\n', await diagnose(w), await text(w))
  throw new Error(`timed out: ${what}`)
}

async function enter(w, name, color, code) {
  await ready(w)
  await js(w, `(() => {
    const type = (sel, v) => { const i = document.querySelector(sel); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })) }
    type('#name', ${JSON.stringify(name)})
    const parts = { color: ${color}, figure: ${color} % 8, mood: ${color} % 6, extra: ${color} % 9 }
    for (const [part, n] of Object.entries(parts)) document.querySelector(\`input[name=\${part}][value="\${n}"]\`).click()
    ${code ? `type('#code', '${code}')` : ''}
    document.querySelector('form[data-form=${code ? 'join' : 'create'}] button').click()
  })()`)
}

const table = (w) => js(w, `[...document.querySelectorAll('.tile')].map((t) => [t.dataset.key, t.querySelector('strong').textContent, t.className.replace(/\\s+/g, ' ')].join('|')).join('\\n')`)
const code = (w) => js(w, `document.querySelector('output.code')?.textContent`)
const playing = (w) => js(w, `[...document.querySelectorAll('.tile video')].filter((v) => v.videoWidth && !v.paused && v.currentTime > 0).length`)
const same = async (wins) => new Set(await Promise.all(wins.map(table))).size === 1
const diagnose = (w) => js(w, `new Promise((r) => { navigator.clipboard.writeText = async (t) => r(t); document.querySelector('[data-do=report]').click() })`)

async function shot(w, name, width, height) {
  w.setMinimumSize(1, 1)
  w.setContentSize(width, height)
  await sleep(700)
  const capture = () => w.webContents.capturePage(undefined, { stayHidden: true })
  // Right after a reload the first capture can fail with UnknownVizError.
  const image = await capture().catch(() => sleep(1000).then(capture))
  writeFileSync(path.join(OUT, `${name}-${width}x${height}.png`), image.toPNG())
  await fits(w, `${name} ${width}x${height}`)
}
async function fits(w, what) {
  // What is scrolled away inside the list of columns is meant to be out of sight.
  const spill = await js(w, `[...document.querySelectorAll('#app *:not(.avatar *, .columns *, .chronicle *, .inside *, .sky *, .reel div *)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).opacity !== '0' && (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1 || r.top < -1) }).map((e) => e.getAttribute('class') || e.tagName).slice(0, 5).join()`)
  assert.equal(spill, '', `${what} runs out of the window: ${spill}`)
}
const mouse = async (w, sel, ...types) => {
  const [x, y] = await js(w, `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2].map(Math.round) })()`)
  for (const type of types) w.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
}

/** F11 there and back, with the key held down. Only a visible window can be fullscreen, and capturing it hangs once it is hidden again. */
async function fullscreen(w, what) {
  w.show()
  await sleep(500)
  const before = w.getBounds()
  const f11 = async () => {
    w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' })
    for (let i = 0; i < 3; i++) w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11', modifiers: ['isAutoRepeat'] })
    w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F11' })
    await sleep(1000)
  }
  await f11()
  assert.equal(w.isFullScreen(), true, `${what}: F11 enters fullscreen`)
  const { width, height } = screen.getDisplayMatching(w.getBounds()).bounds
  assert.deepEqual(await js(w, '[innerWidth, innerHeight]'), [width, height])
  await fits(w, `${what} in fullscreen`)
  await f11()
  assert.equal(w.isFullScreen(), false, `${what}: F11 leaves fullscreen`)
  assert.deepEqual(w.getBounds(), before)
  await fits(w, `${what} after fullscreen`)
  w.hide()
  console.log(`ok   F11 on ${what}: ${width}x${height} and back to ${before.width}x${before.height}`)
}
const shots = async (w, name) => {
  for (const [x, y] of [[1280, 720], [2560, 1440]]) await shot(w, name, x, y)
}

const names = ['Annegret', 'Björn', 'Cemal', 'Dörte', 'Emil', 'Frauke', 'Maximilian-Paul', 'Heidi', 'Ingo', 'Jörg']
/** Opens the host's list of people and removes one of them with the two clicks. */
async function kick(host, id, name) {
  const button = `.roster [data-id="${id}"]`
  await click(host, '[popovertarget=roster]')
  await until('the list of people is open', () => js(host, `!!document.querySelector('.roster:popover-open')`))
  await click(host, button)
  assert.equal(await js(host, `document.querySelector('${button}').innerText`), 'Wirklich?')
  await shots(host, name)
  await click(host, button)
  await until('the list goes on without them', () => js(host, `!!document.querySelector('.roster:popover-open') && !document.querySelector('${button}')`))
  const screen = () => js(host, `document.querySelector('main').className + document.querySelector('main').dataset.key`)
  const under = await screen()
  await goBack(host)
  await until('Back closes the list', () => js(host, `!document.querySelector('.roster:popover-open')`))
  await sleep(300)
  assert.equal(await screen(), under, 'and nothing else')
}
/** The back button and what it says. `off` when there is nothing to go back to. */
const backText = (w) => js(w, `(() => { const b = document.querySelector('header [data-do=back]'); return b.disabled ? 'off' : b.textContent.trim() })()`)
/** A real click, like the player's. */
const goBack = (w) => mouse(w, 'header [data-do=back]', 'mouseMove', 'mouseDown', 'mouseUp')
const row = async (w, name) => (await table(w)).split('\n').find((r) => r.split('|')[1] === name)

async function open(count, game = 'punktewand') {
  const host = await first
  await enter(host, names[0], 0)
  await until('lobby opens', () => code(host))
  const wins = [host]
  const room = await code(host)
  const add = async (i) => {
    wins[i] = createWindow()
    await enter(wins[i], names[i], i, room)
  }
  await Promise.all(names.slice(1, count).map((_, i) => add(i + 1)))
  // The host starts in the library, everyone else waits in the lobby room.
  await until('host sees everyone in the library', async () => (await js(host, `document.querySelectorAll('.library .crowd li').length`)) === count)
  assert.equal(await js(host, `document.querySelectorAll('.library button.cover').length`), 8)
  await until('guests are told to wait', async () => (await Promise.all(wins.slice(1).map(text))).every((t) => t.includes('Der Host sucht ein Spiel aus.')))
  await shots(host, `library-${count}`)
  if (count > 1) await shot(wins[1], `lobby-${count}-waiting`, 1280, 720)
  await choose(host, wins, game)
  await until(`${count} people, same table everywhere`, async () => (await table(host)).split('\n').length === count && (await same(wins)))
  return { host, wins, room, add }
}

async function choose(host, wins, game) {
  await click(host, `button.cover[data-id=${game}]`)
  const chosen = (w) => js(w, `(() => { const i = document.querySelector('.chosen img'); return i?.complete && i.naturalWidth && i.dataset.key })()`)
  await until(`everyone sees the cover of ${game}`, async () => (await Promise.all(wins.map(chosen))).every((id) => id === game))
}

/** Join, camera, drop, rejoin and end with 3 people. */
async function lobby() {
  const start = await first
  await ready(start)
  const spare = createWindow()
  await ready(spare)
  await js(spare, `document.querySelector('#name').focus()`)
  await fullscreen(spare, 'the start page with a focused text field')
  spare.destroy()
  const denied = await js(start, `navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'granted', (e) => e.name)`)
  assert.equal(denied, 'NotAllowedError')
  assert.equal(await js(start, 'typeof require + typeof process'), 'undefinedundefined')
  console.log('ok   microphone refused, no Node access in the page')
  await shots(start, 'home')

  const picked = { color: 7, figure: 4, mood: 1, extra: 6 }
  for (const [part, n] of Object.entries(picked)) await click(start, `input[name=${part}][value="${n}"]`)
  const preview = () => js(start, `document.querySelector('.hero .avatar').outerHTML`)
  const built = await preview()
  start.webContents.reload()
  await until('the avatar is still there after a restart', async () => (await preview().catch(() => '')) === built)
  await shot(start, 'home-avatar', 1280, 720)
  // A 1.0.1 install knows only name, colour and token. Broken values fall back to the first choice.
  await js(start, `localStorage.name = 'Alt'; localStorage.color = '3'; localStorage.mood = '77'; delete localStorage.figure; delete localStorage.extra`)
  const token = await js(start, 'localStorage.token')
  start.webContents.reload()
  await until('an old profile keeps name, colour and token', async () => js(start, `document.querySelector('#name').value === 'Alt' && [...document.querySelectorAll('.part :checked')].map((i) => i.value).join() === '0,0,0,3' && localStorage.token === '${token}'`).catch(() => false))

  const { host, wins, room, add } = await open(3)
  const wrong = createWindow()
  await enter(wrong, 'Niemand', 0, room === 'ABCDEF' ? 'ABCDEG' : 'ABCDEF')
  await until('wrong code is explained', async () => (await text(wrong)).includes('Keine Lobby mit diesem Code'))
  await shot(wrong, 'home-error', 1280, 720)
  wrong.destroy()
  await shots(host, 'lobby-3')

  await click(host, '[data-do=browse]')
  await until('back in the library', () => has(host, '.library .cover'))
  // Back through everything the host came through. The game stays chosen.
  const chosen = await inner(wins[1], '.chosen')
  for (const [what, sel] of [['the lobby room after "Spiel wechseln"', '.lobby .chosen'], ['the library', '.library .cover']]) {
    assert.equal(await backText(host), 'Zurück')
    await goBack(host)
    await until(`Back leads to ${what}`, () => has(host, sel))
  }
  assert.equal(await inner(wins[1], '.chosen'), chosen, 'guests still see the same game')
  await goBack(host)
  await goBack(wins[1])
  await until('leaving asks first', async () => (await backText(host)) === 'Lobby beenden?' && (await backText(wins[1])) === 'Verlassen?')
  await shots(host, 'back-asks')
  await until('and forgets it after 4 seconds', async () => (await backText(host)) === 'Zurück' && (await backText(wins[1])) === 'Zurück', 6_000)
  await choose(host, wins, 'wackelkandidat')
  assert.equal(await js(wins[1], `!!document.querySelector('[data-do=browse], .pick')`), false, 'guests cannot choose')

  // The chosen avatar is saved on the PC and drawn the same in every window.
  const drawn = await Promise.all(wins.map((w) => js(w, `[...document.querySelectorAll('.tile .avatar')].map((a) => a.innerHTML).join('|')`)))
  assert.equal(new Set(drawn).size, 1)
  assert.equal(new Set(drawn[0].split('|')).size, 3)
  console.log('ok   three different avatars, the same in all windows')

  for (const w of wins) await click(w, '[data-do=cam]')
  const allPlay = (n) => async () => (await Promise.all(wins.map(playing))).every((p) => p === n)
  await until('3 webcams play in all windows', allPlay(3))

  const seat = (await row(host, names[2])).split('|')[0]
  wins[2].destroy()
  await until('dropped player is marked', async () => (await row(host, names[2])).includes('is-away'))
  await shot(host, 'lobby-dropped', 1280, 720)
  await add(2)
  await until('same name on the same PC gets the seat back', async () => {
    const r = await row(host, names[2])
    return r.startsWith(seat) && !r.includes('is-away') && (await same(wins))
  })
  await click(wins[2], '[data-do=cam]')
  await until('webcams recover after the rejoin', allPlay(3))
  await click(wins[1], '[data-do=cam]')
  await until('camera off everywhere', allPlay(2))

  assert.equal(await js(wins[1], `!!document.querySelector('.roster')`), false, 'guests cannot kick')
  await kick(host, seat, 'lobby-kick')
  await until('the kicked guest is told why', async () => (await text(wins[2])).includes('Der Host hat dich aus der Lobby entfernt.'))
  await shot(wins[2], 'kicked', 1280, 720)
  await until('the seat is gone everywhere', async () => (await table(host)).split('\n').length === 2 && (await same(wins.slice(0, 2))))
  await sleep(3000)
  assert.ok((await text(wins[2])).includes('Der Host hat dich aus der Lobby entfernt.'), 'no rejoin on its own')
  wins[2].destroy()
  await add(2)
  await until('back with the code on a new seat', async () => { const r = await row(host, names[2]); return !!r && !r.startsWith(seat) && (await same(wins)) })

  writeFileSync(path.join(OUT, 'diagnose-lobby.txt'), await diagnose(wins[2]))
  await goBack(wins[1])
  await until('a guest is asked', async () => (await backText(wins[1])) === 'Verlassen?')
  await goBack(wins[1])
  await until('and leaves with the second click, alone', async () => (await has(wins[1], '#name')) && !(await has(wins[1], '[data-do=back]')) && (await has(wins[2], '.lobby')))
  await enter(wins[1], names[1], 1, room)
  await until('and can come back', () => has(wins[1], '.lobby .chosen'))
  host.close()
  await until('host closes the window: everyone sees "Lobby beendet"', async () => (await Promise.all(wins.slice(1).map(text))).every((t) => t.includes('Lobby beendet')))
  assert.equal(await has(wins[1], '[data-do=back]'), false)
  await shot(wins[1], 'ended', 1280, 720)
}

/** A full table: 10 people, 9 cameras. */
async function ten() {
  const { host, wins } = await open(10)
  await click(host, '.tile:nth-child(3) .pick')
  await until('director shown everywhere', async () => (await table(wins[9])).includes('is-director') && (await same(wins)))
  // One player keeps the avatar tile. Every call here shares one IP address at the broker, so space them out.
  for (const w of wins.slice(0, 9)) {
    await click(w, '[data-do=cam]')
    await sleep(700)
  }
  await until('9 webcams play in all 10 windows', async () => (await Promise.all(wins.map(playing))).every((n) => n === 9), 40_000)
  await shots(host, 'lobby-10')
  await shot(wins[4], 'lobby-10-guest', 1280, 720)
}

/** 10 people play one whole Punktewand game, with a lost player and a lost director on the way. */
async function game() {
  const { host, wins, add } = await open(10)
  let director = wins[2]
  const seat = (await row(host, names[2])).split('|')[0]
  await click(host, `.tile[data-key="${seat}"] .pick`)
  await until('start button for the host', () => js(host, `!!document.querySelector('[data-do=start]')`))
  await click(host, '[data-do=start]')

  // What everyone must agree on: board or question, names, scores and locks. Only the director can choose teams in the row with the search.
  const shared = (w) => js(w, `JSON.stringify([[...document.querySelector('.stage')?.querySelectorAll('.finder') ?? []].reduce((text, f) => (f.innerText ? text.replace(f.innerText + '\\n', '') : text), document.querySelector('.stage')?.innerText), document.querySelectorAll('.board:not([inert]) .field').length, [...document.querySelectorAll('.strip .tile')].map((t) => [t.dataset.key, t.querySelector('.score').textContent, /is-locked/.test(t.className), /is-active/.test(t.className), /is-away/.test(t.className)])])`)
  const leaks = (w) => js(w, `!!document.querySelector('.answer')`)
  const step = async (what, check = async () => true) => {
    const start = Date.now()
    while (Date.now() - start < 25_000) {
      const views = await Promise.all(wins.filter((w) => !w.isDestroyed()).map(shared))
      if (new Set(views).size === 1 && (await check(JSON.parse(views[0])))) {
        for (const w of wins) if (!w.isDestroyed() && w !== director) assert.equal(await leaks(w), false, `${what}: answer panel outside the desk`)
        return JSON.parse(views[0])
      }
      await sleep(20)
    }
    throw new Error(`timed out: ${what}\n${(await Promise.all(wins.map((w) => (w.isDestroyed() ? 'gone' : shared(w))))).join('\n')}`)
  }
  const active = (v) => v[2].find((t) => t[3])?.[0]
  const scores = () => step('scores').then((v) => Object.fromEntries(v[2].map((t) => [t[0], Number(t[1].replace('−', '-'))])))
  const press = (a) => click(director, `[data-act=${a}]`)
  const shotAll = async (name) => {
    await shots(host, `${name}-player`)
    await shots(director, `${name}-director`)
  }

  await step('setup', (v) => v[0]?.includes('Wohnzimmer'))
  assert.equal(await js(host, `document.querySelectorAll('.group').length`), 7)
  // A guest opens a group, scrolls down with the wheel and picks a column with the mouse. Everyone sees whose it is.
  const guest = wins[5]
  await click(guest, `.group[data-id='Film & Serien']`)
  await until('the group is open for the guest alone', async () => (await has(guest, `[data-key='columns-Film & Serien']`)) && (await has(host, '[data-key=columns-Bilderrätsel]')))
  const at = () => js(guest, `document.querySelector('.columns').scrollTop`)
  const [figuren, mobs] = ['t-breakingbad-figuren', 't-minecraft-mobs'].map((id) => `.topicpick[data-id=${id}]`)
  const chosen = (w) => js(w, `[...document.querySelectorAll('.place:not(.is-color)')].map((p) => p.innerText.replace(/\\s+/g, ' ').trim()).join('|')`)
  const everywhere = async (check) => (await Promise.all(wins.map(chosen))).every(check)
  const [x, y] = await js(guest, `(() => { const r = document.querySelector('.columns').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2].map(Math.round) })()`)
  // A hidden window can lose the first turn of the wheel right after the screen changed.
  await until('the mouse wheel scrolls the list', async () => {
    guest.webContents.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: 0, deltaY: -300, canScroll: true })
    return (await at()) > 0
  })
  // The other turns still arrive.
  await sleep(1000)
  await js(guest, `document.querySelector('${figuren}').scrollIntoView({ block: 'center' })`)
  await sleep(500)
  const before = await at()
  assert.ok(before > 0)
  await mouse(guest, figuren, 'mouseDown', 'mouseUp')
  await until("the guest's column with their name in all windows", () => everywhere((c) => c === `Breaking Bad Figuren ${names[5]}`))
  // The director finds theirs by typing, the host picks a picture category with a single click.
  await js(director, `document.querySelector('[name=search]').focus()`)
  await director.webContents.insertText('MINECRAFT mob')
  await until('the search finds the one column', async () => (await js(director, `document.querySelectorAll('.topicpick').length`)) === 1)
  await click(host, '.topicpick[data-id=requisite]')
  await until('the search survives the pick of someone else', async () => (await everywhere((c) => c.includes('Requisite'))) && (await js(director, `document.activeElement.name + document.activeElement.value`)) === 'searchMINECRAFT mob')
  await goBack(host)
  await until('Back removes it', () => everywhere((c) => !c.includes('Requisite')))
  await shots(director, 'game-setup-search')
  await click(director, mobs)
  await until('and the one of the director', () => everywhere((c) => c === `Breaking Bad Figuren ${names[5]}|Minecraft Mobs ${names[2]}`))
  assert.equal(await at(), before, 'the list stays where the guest scrolled to')
  await goBack(guest)
  await until('Back takes only the own pick away', () => everywhere((c) => c === `Minecraft Mobs ${names[2]}`))
  assert.equal(await backText(guest), 'off', 'nothing of their own is left')
  await click(guest, figuren)
  await until('and it can be picked again', () => everywhere((c) => c === `Breaking Bad Figuren ${names[5]}|Minecraft Mobs ${names[2]}`))
  assert.equal(await js(guest, `document.querySelector('.place[data-id=t-minecraft-mobs]').disabled`), true, 'a guest cannot remove the pick of the director')
  await js(guest, `document.querySelector('.columns').focus()`)
  await until('the keyboard scrolls the list', async () => {
    for (const type of ['keyDown', 'keyUp']) guest.webContents.sendInputEvent({ type, keyCode: 'PageDown' })
    return (await at()) > before
  })
  await shots(guest, 'game-setup-guest')
  await click(host, '.topicpick[data-id=wohnzimmer]')
  await until('the picture category', () => everywhere((c) => c.endsWith(`|Wohnzimmer ${names[0]}`)))
  await press('shuffle')
  await until('all 5 places are full', () => everywhere((c) => c.split('|').length === 5))
  assert.ok(await everywhere((c) => c.startsWith(`Breaking Bad Figuren ${names[5]}|Minecraft Mobs ${names[2]}|Wohnzimmer ${names[0]}|`)), 'shuffling keeps what people picked')
  await shotAll('game-setup')
  await press('begin')
  const total = 30
  await step('board', (v) => v[1] === total && v[0].includes('Farbtreffer'))
  console.log(`ok   board with ${total} tiles in all 10 windows`)

  let rounds = 0
  /** Everyone mixes a colour, by mouse and by keyboard. The five rounds end in five different ways. */
  async function mixColors(value) {
    const how = ['all lock', 'reveal', 'skip', 'undo', 'time up'][rounds++]
    const players = wins.filter((w) => !w.isDestroyed() && w !== director)
    await until('the picker in every other window', async () => (await Promise.all(players.map((w) => has(w, '.round .shade')))).every(Boolean) && (await has(director, '.answer.is-swatch')) && !(await has(director, '.shade')))
    assert.ok((await Promise.all(players.map((w) => js(w, `document.querySelector('[data-act=lock]').disabled`)))).every(Boolean), 'nothing to lock before the first touch')
    const started = Date.now()
    await Promise.all(players.map(async (w, i) => {
      await mouse(w, '.shade', 'mouseDown', 'mouseUp')
      await until('the click is there', () => js(w, `document.querySelector('.shade').getAttribute('aria-valuenow') === '50' && !document.querySelector('[data-act=lock]').disabled`))
      await js(w, `document.querySelector('.hue').focus()`)
      for (let k = 0; k <= i; k++) for (const type of ['keyDown', 'keyUp']) w.webContents.sendInputEvent({ type, keyCode: 'Right' })
      await until('the keys too', () => js(w, `Number(document.querySelector('.hue').getAttribute('aria-valuenow')) > ${i}`))
    }))
    // The big picture has the own colour, the copies of the others stay grey. The director sees all of them.
    const seen = await Promise.all(players.map((w) => js(w, `[document.querySelector('.canvas canvas').dataset.paint, [...document.querySelectorAll('.copies canvas')].map((c) => c.dataset.paint)]`)))
    for (const [own, copies] of seen) {
      assert.notEqual(own, String(0x808080))
      assert.deepEqual(copies.filter((c) => c !== String(0x808080)), [own], 'only the own copy has a colour')
    }
    await until('the director sees every colour live', () => js(director, `[...document.querySelectorAll('.copies canvas')].map((c) => c.dataset.paint).sort().join() === ${JSON.stringify(seen.map(([own]) => own).sort().join())}`))
    const filled = `[...document.querySelectorAll('.round canvas')].every((c) => c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 255)`
    await until('every picture is painted', async () => (await Promise.all([...players, director].map((w) => js(w, filled)))).every(Boolean))
    if (rounds === 1) await shots(players[1], 'game-color-player')
    const lockers = how === 'all lock' ? players : players.slice(0, 3)
    for (const w of lockers.slice(0, 3)) await click(w, '[data-act=lock]')
    await until('everyone sees who has locked', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.strip .mark.is-set').length`)))).every((n) => n === 3))
    for (const w of players) {
      const page = await js(w, `document.querySelector('#app').innerHTML`)
      assert.equal(/class="[^"]*(is-result|named|answer)|<img[^>]*data-key="full"/.test(page) || /#[0-9A-F]{6}/i.test(await text(w)), false, 'no colour code and no result before the reveal')
    }
    if (rounds === 1) await shotAll('game-color')
    for (const w of lockers.slice(3)) await click(w, '[data-act=lock]')
    if (how === 'skip') return press('skip')
    if (how === 'reveal' || how === 'undo') await press('reveal')
    await until(`the result in every window: ${how}`, async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.round.is-result .copies p').length`)))).every((n) => n === players.length) && (await Promise.all(wins.map((w) => js(w, `(() => { const i = document.querySelector('.canvas img'); return !!i?.complete && Math.max(i.naturalWidth, i.naturalHeight) > 300 })()`)))).every(Boolean), 30_000)
    if (how === 'time up') assert.ok(Date.now() - started > 20_000)
    const shown = await text(host)
    const names = JSON.parse(readFileSync(path.join(import.meta.dirname, '../src/games/punktewand/colors.json'), 'utf8')).tasks.filter((t) => shown.includes(t.name))
    assert.ok(names.some((t) => t.free === !process.env.FARBTREFFER), `private pictures come first, without them the bundled ones: ${names.map((t) => t.name)}`)
    const won = await js(host, `[...document.querySelectorAll('.copies .is-won')].map((l) => l.dataset.key)`)
    assert.ok(won.length)
    const before = { ...expected }
    for (const id of won) expected[id] = (expected[id] ?? 0) + value
    const right = (v) => v[2].every((t) => Number(t[1].replace('−', '-')) === (expected[t[0]] ?? 0))
    await step('points for the closest', right)
    if (rounds === 1) await shotAll('game-color-result')
    if (how === 'undo') {
      await press('undo')
      for (const id of won) expected[id] = before[id] ?? 0
      await step('points taken back', right)
    }
    await press('close')
  }

  const expected = {}
  const firsts = new Set()
  const turns = []
  for (let n = 0; n < total; n++) {
    if (n === 6) {
      const seat = (await js(host, `[...document.querySelectorAll('.strip .tile')].find((t) => t.innerText.includes('Emil')).dataset.key`))
      const before = (await scores())[seat]
      wins[4].destroy()
      await until('lost player is marked in the game', async () => (await js(host, `document.querySelector('.strip [data-key="${seat}"]').className`)).includes('is-away'))
      await add(4)
      await step('player is back', (v) => v[2].every((t) => !t[4]) && v[1] === total - n)
      assert.equal((await scores())[seat], before)
      console.log(`ok   lost player is back with ${before} points`)
    }
    if (n === 12) {
      wins[2].destroy()
      await until('everyone sees the pause', async () => (await Promise.all(wins.filter((w) => !w.isDestroyed()).map(text))).every((t) => t.includes('Pause: Die Spielleitung ist weg')))
      await shots(host, 'game-paused')
      const next = await js(host, `[...document.querySelectorAll('.choices button')].find((b) => b.innerText === ${JSON.stringify(names[7])}).dataset.id`)
      await click(host, `.choices [data-id="${next}"]`)
      director = wins[7]
      delete expected[next]
      await until('new director has the desk', () => js(director, `!!document.querySelector('[data-act=undo]')`))
      await add(2)
      await step('former director plays on', (v) => v[2].length === 9 && v[2].every((t) => !t[4]))
      console.log('ok   former director is back as a player')
    }
    if (n === 20) {
      const seat = seatOf(await js(host, `[...document.querySelectorAll('.strip .tile')].map((t) => [t.dataset.key, t.innerText])`), names[8])
      await kick(host, seat, 'game-kick')
      await until('the kicked player is told why', async () => (await text(wins[8])).includes('Der Host hat dich aus der Lobby entfernt.'))
      wins[8].destroy()
      await step('one player less, everywhere the same', (v) => v[2].length === 8 && v[2].every((t) => t[0] !== seat) && v[1] === total - n)
      delete expected[seat]
      await add(8)
      await step('back as a new seat with 0 points', (v) => v[2].length === 9 && v[2].at(-1)[0] !== seat && v[2].at(-1)[1] === '0')
      console.log('ok   kicked out of the running game, and back as someone new')
    }
    // Exactly one person is up, never the one before.
    const turn = active(await step('someone is up', active))
    if (turns.length) assert.notEqual(turn, turns.at(-1))
    turns.push(turn)
    const [value, category] = await js(director, `(() => { const f = document.querySelector('.field'); f.click(); return [Number(f.dataset.value), Number(f.dataset.category)] })()`)
    if (category === 5) {
      await mixColors(value)
      if (n < total - 1) await step('board again after the colour', (v) => v[1] === total - 1 - n)
      continue
    }
    await step('question', (v) => v[1] === 0)
    assert.equal(await inner(host, '.panel .worth'), String(value))
    if (category === 2) {
      const picture = (w) => js(w, `(() => { const i = document.querySelector('.panel img'); return !!i?.complete && i.naturalWidth > 300 && i.alt })()`)
      await until('the picture in every window, and its text gives nothing away', async () => (await Promise.all(wins.map(picture))).every((alt) => alt === 'Bild zur Frage'))
      if (value === 100) {
        const sent = await Promise.all(wins.map((w) => js(w, `document.querySelector('.panel img').src`)))
        assert.ok(sent[0].startsWith('data:image/webp;base64,') && new Set(sent).size === 1, 'the own picture reached every window')
        console.log(`ok   own picture in all 10 windows, ${Math.round(sent[0].length / 1024)} KB`)
        await shotAll('game-picture')
      }
    }
    if (n === 0) await shotAll('game-question')
    assert.equal(active(await step('the turn player answers', active)), turn)
    const players = wins.filter((w) => !w.isDestroyed() && w !== director)
    const can = (w) => js(w, `!document.querySelector('[data-act=buzz]').disabled`)
    const waitOpen = async (list) => { while (!(await Promise.all(list.map(can))).every(Boolean)) await sleep(20) }
    assert.equal((await Promise.all(players.map(can))).includes(true), false, 'buzzers stay closed for the turn player')
    if (n % 10 === 4) {
      await press('right')
      expected[turn] = (expected[turn] ?? 0) + value
      await step('points at once', (v) => Number(v[2].find((t) => t[0] === turn)[1].replace('−', '-')) === expected[turn])
      await press('close')
      await step('board again', (v) => v[1] === total - 1 - n)
      continue
    }
    await press('wrong')
    expected[turn] = (expected[turn] ?? 0) - value / 2
    await step('turn player locked, buzzers open', (v) => v[2].find((t) => t[0] === turn)[2] && !active(v))
    const free = []
    for (const w of players) if ((await js(w, `document.querySelector('.strip .is-locked').dataset.key`)) === turn && !(await js(w, `document.querySelector('.buzzer p').innerText`)).includes('gesperrt')) free.push(w)
    assert.equal(free.length, players.length - 1)
    await waitOpen(free)
    if (n % 10 === 9) {
      // Nobody buzzes: 5 seconds with the ring, 4 with the answer, then it goes on without a click.
      const opened = Date.now()
      const ring = () => Promise.all(wins.map((w) => js(w, `[!!document.querySelector('.stage .timer'), !!document.querySelector('.solution')].join()`)))
      await until('the ring in every window', async () => (await ring()).every((r) => r === 'true,false'), 3_000)
      if (n === 9) await shot(host, 'game-buzzers', 1280, 720)
      await until('the answer in every window, without a ring', async () => (await ring()).every((r) => r === 'false,true'), 7_000)
      const shown = Date.now()
      if (n === 9) await shot(host, 'game-time-up', 1280, 720)
      await step('it goes on alone', (v) => v[1] === total - 1 - n)
      const waits = [shown - opened, Date.now() - shown]
      console.log(`ok   nobody buzzed: answer after ${waits[0]} ms, on after ${waits[1]} ms`)
      assert.ok(waits[0] > 3_500 && waits[0] < 6_500 && waits[1] > 2_800 && waits[1] < 5_500)
      continue
    }
    if (n === 1) await js(free[3], `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', cancelable: true }))`)
    else if (n === 2) {
      const [x, y] = await js(free[4], `(() => { const r = document.querySelector('[data-act=buzz]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2].map(Math.round) })()`)
      for (const type of ['mouseDown', 'mouseUp']) free[4].webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
    } else await Promise.all(players.map((w) => click(w, '[data-act=buzz]')))
    let who = active(await step('buzz', active))
    firsts.add(who)
    if (n === 0) await shotAll('game-buzzed')
    if (n % 3 === 0) {
      await press('wrong')
      expected[who] = (expected[who] ?? 0) - value / 2
      const loser = who
      await step('locked out', (v) => v[2].find((t) => t[0] === loser)[2] && !active(v))
      const rest = []
      for (const w of players) if (await can(w)) rest.push(w)
      assert.equal(rest.length, players.length - 2)
      await Promise.all(players.map((w) => click(w, '[data-act=buzz]')))
      who = active(await step('second buzz', active))
      assert.notEqual(who, loser)
    }
    await press('right')
    expected[who] = (expected[who] ?? 0) + value
    if (n === 3) {
      await step('solved', (v) => v[2].every((t) => t[0] !== who || Number(t[1].replace('−', '-')) === expected[who]))
      await press('undo')
      await step('undone', (v) => Number(v[2].find((t) => t[0] === who)[1].replace('−', '-')) === expected[who] - value)
      await press('right')
    }
    if (n % 4 === 0) {
      await until('done', () => js(director, `!!document.querySelector('[data-act=close]:not(:disabled)')`))
      await press('reveal')
      await step('answer for all', () => js(host, `!!document.querySelector('.solution')`))
      if (n === 0) await shotAll('game-revealed')
    }
    await until('close button', () => js(director, `!!document.querySelector('[data-act=close]:not(:disabled)')`))
    await press('close')
    await step('board again', (v) => v[1] === total - 1 - n)
    if (n === 15) await shotAll('game-board')
  }
  await step('ranking', (v) => /gewinnt|Gleichstand/.test(v[0]))
  const final = await scores()
  for (const [id, points] of Object.entries(final)) assert.equal(points, expected[id] ?? 0)
  assert.ok(new Set(turns).size >= 8)
  console.log(`ok   ${total} tiles with 5 colour rounds and 5 pictures, same state after every step, ${firsts.size} different people buzzed first, final scores add up:`, Object.values(final).join(' '))
  await shotAll('game-ranking')
  await click(host, '[data-do=stop]')
  await until('back in the lobby everywhere', async () => (await Promise.all(wins.map(text))).every((t) => t.includes('In der Lobby')) && (await same(wins)))
  await click(host, '[data-do=start]')
  await until('a second game can start', async () => (await text(wins[7])).includes('Mischen'))
  await click(director, '[data-do=stop]')
  await until('lobby again', async () => (await has(host, '.lobby .chosen')) && !/Gemischt|Thema/.test(await text(host)))
  console.log('ok   a second game, and no topic to choose in the lobby')
}

/** 10 people play one whole Wackelkandidat game down to the winner. */
async function hearts() {
  const { host, wins, add } = await open(10, 'wackelkandidat')
  const seats = await Promise.all(names.map(async (n) => (await row(host, n)).split('|')[0]))
  const director = wins[2]
  await click(host, `.tile[data-key="${seats[2]}"] .pick`)
  await until('start button for the host', () => js(host, `!!document.querySelector('[data-do=start]')`))
  await click(host, '[data-do=start]')
  const win = (id) => wins[seats.indexOf(id)]

  // Everything everyone must agree on. Clocks may differ by a moment and are left out.
  const shared = (w) => js(w, `JSON.stringify({ phase: document.querySelector('.phase')?.textContent, card: document.querySelector('.question')?.innerText, tiles: [...document.querySelectorAll('.ring .tile')].map((t) => ({
    id: t.dataset.key, hearts: Number(t.querySelector('.hearts').ariaLabel[0]), joker: !t.querySelector('.joker.is-used'), marks: [...t.querySelectorAll('.markers i')].map((i) => i.className || '-').join(),
    voted: !!t.querySelector('.mark.is-done'), votes: t.querySelector('.votes')?.textContent ?? null, active: /is-active/.test(t.className), away: /is-away/.test(t.className) })) })`)
  const step = async (what, check) => {
    const start = Date.now()
    let views
    while (Date.now() - start < 25_000) {
      views = await Promise.all(wins.filter((w) => !w.isDestroyed()).map(shared))
      const v = JSON.parse(views[0])
      if (new Set(views).size === 1 && v.phase && check(v)) {
        const open = await Promise.all(wins.filter((w) => w !== director && !w.isDestroyed()).map((w) => js(w, `!!document.querySelector('.answer')`)))
        assert.ok(!open.includes(true), `${what}: answer panel outside the desk`)
        return v
      }
      await sleep(15)
    }
    throw new Error(`timed out: ${what}\n${[...new Set(views)].join('\n')}`)
  }
  const press = (a) => click(director, `[data-act=${a}]:not(:disabled)`)
  const can = (a) => js(director, `!!document.querySelector('[data-act=${a}]:not(:disabled)')`)
  const main = () => js(director, `document.querySelector('.desk .primary')?.innerText.trim()`)
  const shotAll = async (name) => {
    await shots(wins[5], `${name}-player`)
    await shots(director, `${name}-director`)
  }
  const active = (v) => v.tiles.find((t) => t.active)?.id
  const alive = (v) => v.tiles.filter((t) => t.hearts > 0)
  const marks = (v) => v.tiles.map((t) => t.marks).join('|')

  let v = await step('first round', (v) => v.tiles.length === 9 && v.phase.includes('Runde 1'))
  // Nine players with 3 hearts each need hundreds of questions, so the director's heart correction shortens it.
  await click(director, '[data-do=adjust]')
  await until('correction buttons', () => js(director, `!!document.querySelector('[data-act=hearts]')`))
  for (const [i, t] of v.tiles.entries()) {
    for (let n = 0; n < (i < 2 ? 1 : 2); n++) {
      const h = (await step('before', () => true)).tiles[i].hearts
      await click(director, `[data-act=hearts][data-id="${t.id}"][data-delta="-1"]`)
      await step('heart taken', (v) => v.tiles[i].hearts === h - 1)
    }
  }
  await shots(director, 'hearts-adjust')
  await fullscreen(wins[9], 'a running game in a second window')
  await click(director, '[data-do=adjust]')

  let questions = 0
  let votes = 0
  const seen = new Set()
  const done = {}
  for (;;) {
    v = await step('stable', () => true)
    if (v.phase === 'Spielende') break
    const label = await main()
    if (v.phase.includes('Fragerunde') || v.phase.includes('Stechen')) {
      if (label !== 'Nächste Frage') {
        const before = v
        await press('next')
        v = await step('round evaluated', (x) => x.phase !== before.phase || x.card !== before.card)
        continue
      }
      await press('next')
      v = await step('question', (x) => x.card !== v.card && active(x))
      questions++
      assert.ok(!seen.has(v.card), `repeated: ${v.card}`)
      seen.add(v.card)
      const who = active(v)
      if (!done.joker) {
        done.joker = true
        await shotAll('hearts-question')
        await click(win(who), '.pass [data-do=adjust]')
        await until('receiver can be chosen', () => js(win(who), `document.querySelectorAll('[data-act=joker]').length === 8`))
        await shots(win(who), 'hearts-joker')
        const to = v.tiles.at(-1).id
        await click(win(who), `[data-act=joker][data-id="${to}"]`)
        v = await step('question handed on', (x) => active(x) === to && !x.tiles.find((t) => t.id === who).joker)
        console.log('ok   joker hands the question on')
      }
      if (questions === 5) {
        const i = seats.indexOf(v.tiles[1].id)
        const before = v.tiles[1]
        wins[i].destroy()
        await until('lost player is marked in the game', async () => JSON.parse(await shared(host)).tiles[1].away)
        await add(i)
        v = await step('player is back', (x) => !x.tiles[1].away)
        assert.deepEqual({ ...v.tiles[1], active: before.active }, before)
        console.log('ok   lost player is back with hearts and joker')
      }
      const before = marks(v)
      const right = questions % 3 !== 0
      await press(right ? 'right' : 'wrong')
      await step('ruling', (x) => marks(x) !== before)
      if (questions === 2) {
        await press('undo')
        await step('undone', (x) => marks(x) === before)
        await press(right ? 'right' : 'wrong')
        await step('ruled again', (x) => marks(x) !== before)
      }
    } else if (await can('closeVote')) {
      const voters = alive(v)
      // The first vote ties twice, with one person not voting. Later ones are clear.
      const tying = votes < 2
      const voting = tying ? voters.slice(0, 8) : voters
      for (const [i, t] of voting.entries()) {
        const target = voters[i < 2 ? 1 - i : tying ? i % 2 : 0]
        // The first vote goes through the markers with a real mouse, after reading the panel there.
        const markers = `.markers[data-act=vote][data-id="${target.id}"]`
        if (votes === 0 && i === 0) {
          const w = win(t.id)
          const panel = () => js(w, `document.querySelector('.wrongs:popover-open')?.innerText ?? ''`)
          await mouse(w, markers, 'mouseMove')
          await until('the panel opens on hover', async () => (await panel()).includes('Falsch beantwortet'))
          const open = await panel()
          assert.match(open, /Richtig wäre: \S/)
          await sleep(2500)
          assert.equal(await panel(), open, 'open while the clock runs')
          await shots(w, 'hearts-wrong')
          await mouse(w, '.phase', 'mouseMove')
          await until('the panel closes', async () => !(await panel()))
          w.showInactive()
          w.focus()
          await js(w, `document.querySelector(${JSON.stringify(markers)}).focus({ focusVisible: true })`)
          await until('the panel opens on keyboard focus', async () => (await panel()) === open)
          w.hide()
          await mouse(w, markers, 'mouseMove', 'mouseDown', 'mouseUp')
          await step('vote through the markers', (x) => x.tiles.find((y) => y.id === t.id).voted)
          assert.equal(await js(w, `document.querySelector('.tile.is-chosen').dataset.key`), target.id)
          console.log('ok   a click on the markers casts the vote')
        } else await click(win(t.id), `.vote[data-id="${target.id}"]`)
      }
      // With one vote missing the director counts, otherwise the last vote does.
      if (tying) {
        v = await step('all but one voted', (x) => x.tiles.filter((t) => t.voted).length === voting.length)
        assert.equal(voting.length, voters.length - 1)
        assert.ok(v.tiles.every((t) => t.votes === null), 'no totals before the count')
        if (votes === 0) await shotAll('hearts-vote')
        await press('closeVote')
      }
      votes++
      v = await step('counted', (x) => x.phase.includes('Ergebnis') && x.tiles.some((t) => t.votes !== null))
      if (v.card.includes('Gleichstand')) console.log(`ok   vote ${votes} ends in a tie`)
      else if (!done.loss) {
        done.loss = true
        await shot(wins[5], 'hearts-loss', 1280, 720)
        await sleep(3500)
        await shots(wins[5], 'hearts-reveal')
      }
    } else if (await can('runoff')) {
      await press('runoff')
      await step('runoff', (x) => x.phase.includes('Stichwahl'))
      if (!done.runoff) await shots(wins[5], 'hearts-runoff')
      done.runoff = true
    } else if (await can('decide')) {
      if (!done.decide) await shots(director, 'hearts-decide')
      done.decide = true
      const before = v.tiles.reduce((n, t) => n + t.hearts, 0)
      await press('decide')
      await step('decided', (x) => x.tiles.reduce((n, t) => n + t.hearts, 0) === before - 1)
      console.log('ok   the director settles the second tie')
    } else {
      const before = v
      await press('next')
      await step('on', (x) => x.phase !== before.phase)
    }
  }
  assert.equal(alive(v).length, 1)
  assert.ok(done.runoff && done.decide && done.loss && done.joker)
  console.log(`ok   ${questions} questions and ${votes} votes, same state after every step, one winner: ${v.card.split('\n').at(-1)}`)
  await shotAll('hearts-over')
  await click(host, '[data-do=stop]')
  await until('back in the lobby everywhere', async () => (await Promise.all(wins.map(text))).every((t) => t.includes('In der Lobby')) && (await same(wins)))
}

/** 8 people play Werwölfe to the end, without a director. The host's clocks run faster. */
async function wolves() {
  const FAST = 12
  const { host, wins, add } = await open(8, 'werwoelfe')
  assert.equal(await js(host, `!!document.querySelector('.pick, .is-director')`), false, 'nobody can get the lead')
  // Only the rules use these two. The connection has its own clock.
  await js(host, `{ const wait = setTimeout, from = Date.now(), now = Date.now; window.setTimeout = (f, ms, ...a) => wait(f, ms / ${FAST}, ...a); Date.now = () => from + (now() - from) * ${FAST} }; 0`)
  await click(wins[0], '[data-do=cam]')
  await click(wins[1], '[data-do=cam]')
  await until('two cameras play', async () => (await Promise.all(wins.map(playing))).every((n) => n === 2))
  await click(host, '[data-do=start]')
  await until('everyone sees the deck', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.rolecard').length`)))).every((n) => n === 11))
  assert.equal(await js(wins[1], `!!document.querySelector('[data-act]')`), false, 'guests cannot change it')
  await click(host, '[data-act=role][data-id=alte]')
  await until('a role more for everyone', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.deck i svg').length`)))).every((n) => n === 6))
  await shots(host, 'wolves-setup')
  await click(host, '[data-act=deal]')
  const has = (w, sel) => js(w, `!!document.querySelector(${JSON.stringify(sel)})`)
  await until('everyone has a card', async () => (await Promise.all(wins.map((w) => has(w, '.dealt .mycard')))).every(Boolean))
  const card = (w) => js(w, `document.querySelector('.mycard .front strong').textContent`)
  const roles = await Promise.all(wins.map(card))
  assert.deepEqual(roles.toSorted(), ['Der Alte', 'Flugzeugträger', 'Goethe', 'Hexe', 'Jäger', 'Seherin', 'Werwolf', 'Werwolf'])
  const shown = (w) => js(w, `getComputedStyle(document.querySelector('.mycard .front')).visibility`)
  assert.equal(await shown(wins[3]), 'hidden')
  await mouse(wins[3], '.mycard', 'mouseMove', 'mouseDown')
  await until('the card shows its front while it is held', async () => (await shown(wins[3])) === 'visible')
  await shot(wins[3], 'wolves-card', 1280, 720)
  await mouse(wins[3], '.mycard', 'mouseUp')
  await until('and hides it again', async () => (await shown(wins[3])) === 'hidden')
  for (const w of wins) await click(w, '[data-act=done]')

  const phase = (w) => js(w, `document.querySelector('.phase')?.textContent ?? ''`)
  const dead = (w) => js(w, `[...document.querySelectorAll('.ring .tile.is-out')].map((t) => t.dataset.key).join()`)
  const seen = new Set()
  const once = async (name, w) => { if (!seen.has(name)) { seen.add(name); await shot(w, `wolves-${name}`, 1280, 720) } }
  let left = null
  const start = Date.now()
  while (!(await phase(host)).includes('Spielende')) {
    assert.ok(Date.now() - start < 240_000, `the game does not end: ${await text(host)}`)
    for (const [i, w] of wins.entries()) {
      if (w.isDestroyed()) continue
      const now = await phase(w)
      if (now.startsWith('Nacht')) {
        const other = await js(w, `[...document.querySelectorAll('.stage video')].map((v) => v.dataset.player).join()`)
        assert.ok(!other || roles[i] === 'Werwolf', 'no pictures of others at night')
        await once((await has(w, '.asleep')) ? 'asleep' : 'awake', w)
      }
      // Everyone votes for the first picture, so somebody goes every day. The wolves agree the same way.
      if (await has(w, '.vote:not([aria-pressed=true])') && !(await has(w, '.vote[aria-pressed=true]'))) await js(w, `document.querySelector('.vote')?.click()`)
      if (await has(w, '.desk [data-act=done]:not(:disabled)')) await js(w, `document.querySelector('.desk [data-act=done]:not(:disabled)')?.click()`)
    }
    if ((await phase(host)).includes('Diskussion') && (await has(host, '[data-act=openVote]'))) {
      await once('day', host)
      if (left === null) {
        left = wins.findLastIndex((w, i) => i > 1)
        const role = roles[left]
        wins[left].destroy()
        await until('the lost player is marked', () => has(host, '.tile.is-away'))
        await add(left)
        await until('and is back with the same card', async () => (await has(wins[left], '.mycard')) && (await card(wins[left])) === role)
        assert.equal(await dead(wins[left]), await dead(host))
      }
      await click(host, '[data-act=pause]')
      await until('a pause for everyone', async () => (await Promise.all(wins.map((w) => has(w, '.moment')))).every(Boolean))
      await click(host, '.moment [data-act=pause]')
      await until('and on', async () => !(await has(host, '.moment')))
      await js(host, `document.querySelector('[data-act=openVote]')?.click()`)
    }
    if ((await phase(host)).includes('Abstimmung')) await once('vote', wins[1])
    await sleep(60)
  }
  await until('everyone sees the same end', async () => new Set(await Promise.all(wins.map((w) => js(w, `document.querySelector('.ending')?.innerText`)))).size === 1)
  const ending = await js(host, `document.querySelector('.ending').innerText`)
  assert.match(ending, /gewinn(t|en)/)
  assert.match(ending, /Nacht 1/)
  console.log(`ok   ${ending.split('\n')[0]}`)
  await shots(host, 'wolves-over')
  await click(host, '[data-act=again]')
  await until('another round with the same deck', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.deck i svg').length`)))).every((n) => n === 6))
  await click(wins[1], '[data-do=voice]')
  assert.equal(await js(wins[1], 'localStorage.voice'), 'off')
  await click(host, '[data-act=deal]')
  await until('cards again', () => has(host, '.dealt'))
  await click(host, '[data-act=pause]')
  await until('pause', () => has(host, '.moment [data-do=stop]'))
  await click(host, '.moment [data-do=stop]')
  await until('back in the lobby everywhere', async () => (await Promise.all(wins.map(text))).every((t) => t.includes('In der Lobby')) && (await same(wins)))
}

const has = (w, sel) => js(w, `!!document.querySelector(${JSON.stringify(sel)})`)
const inner = (w, sel) => js(w, `document.querySelector(${JSON.stringify(sel)})?.textContent.trim() ?? ''`)
const begin = async (host, wins, sel) => {
  await until('the start button works', () => has(host, '[data-do=start]:not(:disabled)'))
  await click(host, '[data-do=start]')
  await until('everyone sees the setup', async () => (await Promise.all(wins.map((w) => has(w, sel)))).every(Boolean))
}
/** Puts the first people into the first team and so on, everyone with their own click. */
const joinTeams = async (wins, plan) => {
  for (const [i, w] of wins.entries()) await click(w, `.team.t${plan[i]} [data-act=team]`)
  await until('everyone is in a team', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.team .member').length`)))).every((n) => n === wins.length))
}

/** Höher oder Tiefer: a run alone, then two teams, with someone who drops out and comes back. */
async function higher() {
  const bank = JSON.parse(readFileSync(path.join(import.meta.dirname, '../src/games/hoehertiefer/items.json'), 'utf8')).categories
  const { host, wins, add } = await open(1, 'hoehertiefer')
  await begin(host, wins, '.pool')
  assert.equal(await inner(host, '.settings .setting strong'), 'Solo')
  assert.equal(await has(host, '[data-act=mode]'), false, 'nothing else is offered to one person')
  // Only Google-Suchen: a small number would also stand somewhere else in the page.
  for (const c of bank.slice(1)) await click(host, `[data-act=category][data-id=${c.id}]`)
  await click(host, '[data-act=begin]')
  const names2 = (w) => js(w, `[...document.querySelectorAll('.item h2')].map((h) => h.textContent)`)
  /** The two values on the table. Names like Berlin stand in several categories. */
  const values = async (w) => {
    const phase = await inner(w, '.phase')
    const { items } = bank.find((c) => phase.endsWith(`, ${c.name}`))
    return (await names2(w)).map((name) => items.find((i) => i.name === name).value)
  }
  const right = async (w) => { const [a, b] = await values(w); return b > a ? 1 : -1 }
  const pick = (w, delta) => click(w, `[data-act=pick][data-delta="${delta}"]`)
  for (let n = 1; n <= 4; n++) {
    await until(`round ${n} alone`, async () => (await has(host, '[data-act=pick]:not(:disabled)')) && (await inner(host, '.phase')).includes(`Runde ${n},`))
    assert.equal(await has(host, '.timer'), false, 'no clock')
    const answer = await right(host)
    const hidden = new Intl.NumberFormat('de-DE').format((await values(host))[1])
    assert.ok(!(await js(host, 'document.body.innerHTML')).includes(hidden), 'the value is not in the page')
    await pick(host, n < 4 ? answer : -answer)
    await until('the value runs up to its end', async () => (await js(host, `document.querySelector('.is-open output')?.textContent`)) === hidden)
    await click(host, '[data-act=next]')
  }
  await until('the first mistake ends it', () => has(host, '.ranking'))
  assert.match(await inner(host, '.ranking h2'), /Neuer Rekord: 3 richtig/)
  await shots(host, 'higher-solo')
  await click(host, '[data-act=again]')
  await until('the record stands in the setup', async () => (await inner(host, '.desk .note')).includes('3 richtig'))
  await click(host, '[data-do=stop]')
  await until('back in the lobby', async () => (await text(host)).includes('In der Lobby'))

  await Promise.all([1, 2, 3].map(add))
  await until('four people', async () => (await table(host)).split('\n').length === 4 && (await same(wins)))
  await begin(host, wins, '.pool')
  assert.equal(await has(wins[1], '[data-act=mode], [data-act=begin]'), false, 'guests only look')
  await click(host, '[data-act=mode][data-id=teams]')
  await until('teams can be chosen', async () => (await Promise.all(wins.map((w) => has(w, '.team.t1')))).every(Boolean))
  await joinTeams(wins, [0, 0, 1, 1])
  await shots(wins[2], 'higher-teams')
  await click(host, '[data-act=begin]')
  const mine = (w) => js(w, `[...document.querySelectorAll('.strip .mark')].filter((m) => /Höher|Tiefer/.test(m.textContent)).length`)
  for (let n = 1; n <= 10; n++) {
    await until(`round ${n} in teams`, async () => (await Promise.all(wins.map((w) => inner(w, '.phase')))).every((t) => t.includes(`Runde ${n} von 10`)) && (await Promise.all(wins.map((w) => has(w, '[data-act=pick]:not(:disabled)')))).every(Boolean))
    const answer = await right(host)
    if (n === 3) {
      wins[3].destroy()
      await until('the lost player is marked', () => has(host, '.strip .is-away'))
      await add(3)
      await until('and is back in the round', async () => (await has(wins[3], '[data-act=pick]')) && !(await has(host, '.strip .is-away')))
    }
    await pick(wins[0], answer)
    await until('only the own team sees the pick', async () => (await mine(wins[1])) === 1)
    assert.deepEqual([await mine(wins[2]), await mine(wins[3])], [0, 0])
    await pick(wins[1], answer)
    await pick(wins[2], n % 2 ? answer : -answer)
    await pick(wins[3], n % 2 ? answer : -answer)
    await until('the reveal comes early', async () => (await Promise.all(wins.map((w) => has(w, '.verdict')))).every(Boolean))
    assert.deepEqual(await js(wins[3], `[...document.querySelectorAll('.scores output')].map((o) => +o.textContent)`), [n, Math.ceil(n / 2)])
    if (n === 1) { await sleep(1500); await shots(wins[2], 'higher-reveal') }
    await js(host, `document.querySelector('[data-act=next]')?.click()`)
  }
  await until('the same ranking everywhere', async () => (await Promise.all(wins.map((w) => inner(w, '.ranking h2')))).every((t) => t === 'Team Blau gewinnt'))
  await shots(host, 'higher-over')
  await click(host, '[data-do=stop]')
  await until('back in the lobby everywhere', async () => (await Promise.all(wins.map(text))).every((t) => t.includes('In der Lobby')) && (await same(wins)))
}

/** Gleiche Welle: 2 against 3 until the end, with a clue giver who drops out while typing. */
async function waves() {
  const { host, wins, add } = await open(5, 'gleichewelle')
  await begin(host, wins, '.teams')
  await joinTeams(wins, [0, 0, 1, 1, 1])
  await click(host, '[data-act=turns][data-value="4"]')
  await click(host, '[data-act=begin]')
  const giving = async () => { for (const [i, w] of wins.entries()) if (!w.isDestroyed() && (await has(w, 'form[data-say=clue]'))) return i }
  const number = (w) => js(w, `Number(document.querySelector('.mycard.number .front strong')?.textContent ?? NaN)`)
  const value = (w) => js(w, `document.querySelector('#clue')?.value`)
  const team = [0, 0, 1, 1, 1]
  let dropped = false
  let refused = false
  for (let n = 1; !(await has(host, '.ranking')); n++) {
    assert.ok(n < 30, 'the game does not end')
    await until(`turn ${n}`, async () => (await giving()) !== undefined)
    let g = await giving()
    if (team[g] === 1 && !dropped) {
      dropped = true
      await wins[g].webContents.insertText('Halber Hinw')
      wins[g].destroy()
      const old = g
      await until('the next one takes over', async () => ![undefined, old].includes(await giving()))
      await add(old)
      await until('and the lost one is back as a guesser', async () => (await has(wins[old], '.wave')) && !(await has(wins[old], '.mycard.number')))
      g = await giving()
    }
    const w = wins[g]
    const secret = await number(w)
    assert.ok(secret >= 1 && secret <= 10)
    const guessers = wins.filter((x, i) => i !== g && team[i] === team[g])
    for (const x of guessers) assert.equal(await has(x, '.mycard.number'), false, 'no number for the guessers')
    if (!refused) {
      refused = true
      assert.equal(await js(w, `getComputedStyle(document.querySelector('.number .front')).visibility`), 'hidden')
      await mouse(w, '.mycard.number', 'mouseMove', 'mouseDown')
      await until('the number shows while the card is held', async () => (await js(w, `getComputedStyle(document.querySelector('.number .front')).visibility`)) === 'visible')
      await mouse(w, '.mycard.number', 'mouseUp')
      await js(w, `document.querySelector('#clue').focus()`)
      await w.webContents.insertText('sieben Xylophone')
      await js(w, `document.querySelector('#clue').setSelectionRange(3, 3)`)
      // Enter sends it.
      for (const type of ['keyDown', 'char', 'keyUp']) w.webContents.sendInputEvent({ type, keyCode: 'Enter' })
      await until('the clue is refused with a reason', async () => (await inner(w, '#clue-problem')).includes('Zahlwörter'))
      await sleep(2200)
      assert.deepEqual(await js(w, `[document.activeElement.id, document.querySelector('#clue').value, document.activeElement.selectionStart]`), ['clue', 'sieben Xylophone', 3], 'text, focus and cursor stay')
      await shots(w, 'waves-refused')
      await js(w, `document.querySelector('#clue').value = ''`)
    }
    if ((await value(w)) === '') { await js(w, `document.querySelector('#clue').focus()`); await w.webContents.insertText('Xylophone') }
    await click(w, 'form[data-say=clue] button')
    await until('the guessers see the clue', async () => (await Promise.all(guessers.map((x) => inner(x, '.say blockquote')))).every((t) => t === 'Xylophone'))
    if (n === 1) {
      await click(guessers[0], '[data-act=joker][data-id=schere]')
      await until('two numbers are gone everywhere', async () => (await Promise.all(wins.map((x) => js(x, `document.querySelectorAll('.is-cut').length`)))).every((c) => c === 2))
    }
    // The first team always hits, the second one is far off, so there is no tie.
    const target = team[g] === 0 ? secret : secret > 5 ? 1 : 10
    await click(guessers[0], `[data-act=mark][data-value="${target}"]`)
    await until('the marker moves everywhere', async () => (await Promise.all(wins.map((x) => js(x, `document.querySelector('.is-marked button')?.dataset.value`)))).every((v) => v === String(target)))
    if (n < 3) await shots(guessers[0], `waves-guess-${n}`)
    for (const x of guessers) await click(x, '[data-act=confirm]')
    await until('the reveal', async () => (await Promise.all(wins.map((x) => inner(x, '.gain')))).every((t) => t === (team[g] === 0 ? '+3 Punkte' : '−2 Punkte')))
    if (n === 1) await shots(host, 'waves-reveal')
    await click(host, '[data-act=next]')
    await until('on', async () => !(await has(host, '.gain')))
  }
  assert.deepEqual(await js(host, `[...document.querySelectorAll('.ranking output')].map((o) => o.textContent)`), ['12', '−8'])
  await shots(host, 'waves-over')
  await click(host, '[data-act=again]')
  await until('everyone is back in the setup with their team', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.team .member').length`)))).every((n) => n === 5))
  await click(host, '[data-do=stop]')
  await until('back in the lobby everywhere', async () => (await Promise.all(wins.map(text))).every((t) => t.includes('In der Lobby')))
}

/** Punktewand in three teams of unequal size: columns and teams are picked side by side, then locks, points, the colours and the podium. */
async function crews() {
  const { host, wins, add } = await open(6)
  const seats = await Promise.all(names.slice(0, 6).map(async (n) => (await row(host, n)).split('|')[0]))
  const director = wins[2]
  await click(host, `.tile[data-key="${seats[2]}"] .pick`)
  await begin(host, wins, '.picker')
  const everyone = async (what, check) => until(what, async () => (await Promise.all(wins.map(check))).every(Boolean))
  assert.equal(await has(host, '[data-act=mode]'), false, 'only the director sets up')
  await click(director, '[data-act=mode][data-id=teams]')
  await everyone('everyone is asked for a team', (w) => has(w, '.toteams'))
  for (const w of wins) await click(w, '.toteams')
  await until('the director sees the teams', () => has(director, '[data-act=teams]'))
  await click(director, '[data-act=teams][data-value="3"]')
  await everyone('three teams', (w) => js(w, `document.querySelectorAll('.team').length === 3`))
  const playing = [0, 1, 3, 4, 5]
  const plan = { 0: 0, 1: 0, 3: 1, 4: 1, 5: 2 }
  await joinTeams(playing.map((i) => wins[i]), Object.values(plan))
  assert.equal(await has(director, '[data-act=begin]:not(:disabled)'), false, 'the columns are missing')
  await click(wins[5], `.group[data-id='Film & Serien']`)
  await until('back to the columns', () => has(wins[5], '.topicpick'))
  await click(wins[5], '.topicpick[data-id=t-breakingbad-figuren]')
  await click(director, '[data-act=shuffle]')
  await until('ready', () => has(director, '[data-act=begin]:not(:disabled)'))
  await shots(director, 'crews-setup')
  await click(director, '[data-act=begin]')

  const score = Object.fromEntries(playing.map((i) => [i, 0]))
  const total = [0, 0, 0]
  const give = (i, points) => { score[i] += points; total[plan[i]] += points }
  const num = `(o) => Number(o.textContent.trim().replace('−', '-'))`
  const shown = (w) => js(w, `JSON.stringify([[...document.querySelectorAll('.totals output')].map(${num}), Object.fromEntries([...document.querySelectorAll('.strip .tile')].map((t) => [t.dataset.key, (${num})(t.querySelector('.score'))]))])`)
  const points = (what) => everyone(what, async (w) => { const [teams, people] = JSON.parse(await shown(w)); return teams.join() === total.join() && playing.every((i) => people[seats[i]] === score[i]) })
  const active = async () => seats.indexOf(await js(host, `document.querySelector('.strip .tile.is-active')?.dataset.key ?? ''`))
  const locked = (w) => js(w, `[...document.querySelectorAll('.strip .is-locked')].map((t) => t.dataset.key).sort().join()`)
  const crew = (...teams) => playing.filter((i) => teams.includes(plan[i])).map((i) => seats[i]).sort().join()
  const order = []
  let drops = 0
  await points('the board, all at 0')
  for (let n = 0; n < 12; n++) {
    await until('someone is up', async () => (await active()) >= 0)
    const turn = await active()
    order.push(plan[turn])
    assert.ok((await inner(director, '.turn')).includes(names[turn]) && /Team|Blau|Rot|Grün/.test(await inner(director, '.turn')), 'team and person')
    await js(director, `[...document.querySelectorAll('.field')].filter((f) => f.dataset.category < 5)[0].click()`)
    await everyone(`question ${n + 1}`, (w) => has(w, '.panel .worth'))
    const value = Number(await inner(host, '.panel .worth'))
    if (n % 4 === 3) {
      await click(director, '[data-act=right]')
      give(turn, value)
      await points('right at once')
    } else {
      await click(director, '[data-act=wrong]')
      give(turn, -value / 2)
      await everyone('the whole team is locked', async (w) => (await locked(w)) === crew(plan[turn]))
      if (n === 0) for (const w of [host, director]) await shots(w, `crews-locked-${w === host ? 'player' : 'director'}`)
      // The next team answers wrong too, then the last one is right.
      const [second, third] = [0, 1, 2].filter((t) => t !== plan[turn])
      const buzz = async (team) => {
        const i = playing.findLast((x) => plan[x] === team)
        await until('the buzzer is open', () => has(wins[i], '[data-act=buzz]:not(:disabled)'))
        await click(wins[i], '[data-act=buzz]')
        await until('the director rules', () => has(director, '[data-act=wrong]:not(:disabled)'))
        return i
      }
      const s = await buzz(second)
      await click(director, '[data-act=wrong]')
      give(s, -value / 2)
      await everyone('two teams are locked', async (w) => (await locked(w)) === crew(plan[turn], second))
      if (n === 1) {
        await click(director, '[data-act=undo]')
        give(s, value / 2)
        await points('undone for person and team')
        await click(director, '[data-act=wrong]')
        give(s, -value / 2)
      }
      const r = await buzz(third)
      await click(director, '[data-act=right]')
      give(r, value)
      await points('points for person and team')
    }
    await click(director, '[data-act=close]')
    await everyone('the board again', (w) => has(w, '.board:not([inert])'))
    if (n === 4) {
      wins[4].destroy()
      await until('a player is offline', () => has(host, `.tile[data-key="${seats[4]}"].is-away`))
      drops++
      await add(4)
      await points('back in the same team')
    }
  }
  for (let n = 3; n < order.length; n++) assert.equal(order[n], order[n - 3], `the teams take turns: ${order}`)
  assert.equal(drops, 1)
  await shots(host, 'crews-board')

  // Two people of one team never touch the picker, so only one of the others can win.
  await js(director, `document.querySelector('.field[data-category="5"]').click()`)
  const color = Number(await js(director, `document.querySelector('.worth')?.textContent ?? 100`))
  await until('the pickers', () => has(wins[5], '.round .shade'))
  await mouse(wins[5], '.shade', 'mouseDown', 'mouseUp')
  await until('a colour', () => has(wins[5], '[data-act=lock]:not(:disabled)'))
  await click(wins[5], '[data-act=lock]')
  await until('it is locked', () => has(director, '.strip .mark.is-set'))
  await click(director, '[data-act=reveal]')
  give(5, color)
  await points('the colour counts for the team')
  await click(director, '[data-act=close]')
  await everyone('the board after the colour', (w) => has(w, '.board:not([inert])'))
  await click(director, '[data-do=adjust]')
  await click(director, `.stepper [data-id="${seats[0]}"][data-delta="100"]`)
  give(0, 100)
  await points('the correction too')
  await click(director, '[data-act=end]')
  if (!(await has(host, '.ranking'))) await click(director, '[data-act=end]')
  await everyone('the podium', (w) => js(w, `document.querySelectorAll('.ranking').length === 2`))
  assert.deepEqual((await js(host, `[...document.querySelectorAll('.ranks > .ranking output')].map(${num})`)).toSorted((a, b) => b - a), total.toSorted((a, b) => b - a))
  assert.deepEqual(await js(host, `[...document.querySelectorAll('.ranks section output')].map(${num})`), Object.values(score).sort((a, b) => b - a))
  await shots(host, 'crews-over')
}

/** Steilkurve: ten people, four teams of unequal size, all 30 questions, all jokers, and someone who drops out and comes back. */
async function steep() {
  const { host, wins, add } = await open(10, 'steilkurve')
  const seats = await Promise.all(names.map(async (n) => (await row(host, n)).split('|')[0]))
  const director = wins[2]
  await click(host, `.tile[data-key="${seats[2]}"] .pick`)
  for (const w of [host, director, wins[4]]) {
    await click(w, '[data-do=cam]')
    await sleep(700)
  }
  await begin(host, wins, '.options-page')
  assert.equal(await has(host, '[data-act=mode]'), false, 'only the director sets up')
  await click(director, '[data-act=mode][data-id=teams]')
  await until('the mode is on', () => has(director, '[data-act=teams]'))
  await click(director, '[data-act=teams][data-value="4"]')
  await until('four teams everywhere', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.team').length`)))).every((n) => n === 4))
  const playing = [0, 1, 3, 4, 5, 6, 7, 8, 9]
  const plan = { 0: 0, 1: 0, 3: 0, 4: 1, 5: 1, 6: 2, 7: 2, 8: 3, 9: 3 }
  await joinTeams(playing.map((i) => wins[i]), Object.values(plan))
  await shots(director, 'steep-setup')
  await click(director, '[data-act=begin]')

  const score = Object.fromEntries(playing.map((i) => [i, 0]))
  const everyone = async (what, check) => until(what, async () => (await Promise.all(wins.map(check))).every(Boolean))
  const shown = (w) => js(w, `[...document.querySelectorAll('.strip .tile')].map((t) => t.dataset.key + ' ' + t.querySelector('.score').textContent.trim().replace('−', '-')).sort().join()`)
  const locked = (w) => js(w, `document.querySelectorAll('.strip .mark.is-done').length`)
  const joker = (i, id) => click(wins[i], `.jokers [data-act=joker][data-id=${id}]`)
  const letters = (w) => js(w, `document.querySelectorAll('.strip .mark b').length`)

  for (let n = 1; n <= 30; n++) {
    const value = Math.ceil(n / 2)
    await everyone(`question ${n}`, async (w) => (await inner(w, '.top .number')).startsWith(`Frage ${n} von 30`) && (await js(w, `document.querySelectorAll('.option').length`)) === 4)
    assert.ok((await inner(host, '.top .number')).endsWith(value === 1 ? '1 Punkt' : `${value} Punkte`))
    assert.equal(await js(host, `[...document.querySelectorAll('.ladder li')].findIndex((l) => l.ariaCurrent)`), n - 1)
    const right = 'ABCD'.indexOf((await inner(director, '.answer strong'))[0])
    assert.equal(await has(host, '.answer'), false)
    let risky = null
    if (n === 1) {
      await joker(0, 'risiko')
      risky = 0
      await everyone('everyone sees who takes the risk', async (w) => (await inner(w, '.flash')) === 'Annegret setzt das Risiko ein' && (await inner(w, '.marks .played')) === 'Risiko')
      await shots(wins[1], 'steep-joker')
      assert.equal(await js(wins[1], `[...document.querySelectorAll('.jokers button')].every((b) => b.disabled && b.innerText.includes('Schon ein Joker'))`), true)
      await until('the pop-up goes', () => js(wins[1], `getComputedStyle(document.querySelector('.flash')).visibility === 'hidden'`))
    }
    if (n === 2) {
      await joker(1, 'halb')
      await until('two answers are gone', () => js(wins[1], `document.querySelectorAll('.option.is-cut:disabled').length === 2`))
      for (const w of wins) if (w !== wins[1]) assert.equal(await has(w, '.is-cut'), false, 'for nobody else')
      await shots(wins[1], 'steep-half')
    }
    if (n === 4) {
      await Promise.all([joker(4, 'risiko'), joker(5, 'risiko')])
      await everyone('two at once, one counts', async (w) => (await js(w, `document.querySelectorAll('.marks .played').length`)) === 1)
      risky = seats.indexOf(await js(host, `document.querySelector('.tile:has(.played)').dataset.key`))
    }
    // Nobody answers the same way every time, and in some questions two people say nothing.
    const quiet = n % 6 === 0 ? [3, 8] : []
    const said = playing.filter((i) => !quiet.includes(i))
    const isRight = (i) => (i * 7 + n * 3) % 5 < 3
    const answer = (i) => click(wins[i], isRight(i) ? `.option[data-value="${right}"]` : `.option:not(:disabled, [data-value="${right}"])`)
    for (const i of said.slice(0, 4)) await answer(i)
    if (n === 3) {
      await until('four answers', async () => (await locked(host)) === 4)
      await joker(9, 'spion')
      await until('the spy sees them', async () => (await letters(wins[9])) === 4)
      assert.deepEqual([await letters(host), await has(host, '.options .by')], [0, false], 'nobody else does')
      await shots(wins[9], 'steep-spy')
      await click(wins[9], '.jokers [data-do=adjust]')
      await until('the spy hides them', async () => (await letters(wins[9])) === 0 && !(await has(wins[9], '.options .by')))
      await click(wins[9], '.jokers [data-do=adjust]')
    }
    for (const i of said.slice(4)) await answer(i)
    await everyone(`${said.length} have answered`, async (w) => (await locked(w)) === said.length)
    if (n === 10) {
      wins[5].destroy()
      await until('a player is offline', () => has(host, `.tile[data-key="${seats[5]}"].is-away`))
      await add(5)
      await until('back with the score, the jokers and the answer', async () =>
        (await has(wins[5], '.option.is-mine')) && (await shown(wins[5])) === (await shown(host)) && (await js(wins[5], `document.querySelectorAll('.jokers button:disabled').length`)) === 3)
    }
    if (n === 12) await shots(director, 'steep-director')
    await click(director, '[data-act=reveal]')
    if (quiet.length) {
      await until('the button asks first', async () => (await inner(director, '[data-act=reveal]')) === 'Noch 2 offen, trotzdem auflösen?')
      await click(director, '[data-act=reveal]')
    }
    for (const i of playing) {
      const hit = said.includes(i) && isRight(i)
      score[i] += hit ? value * (risky === i ? 2 : 1) : risky === i ? -value : 0
    }
    const wanted = playing.map((i) => `${seats[i]} ${score[i]}`).sort().join()
    await everyone('the reveal, with the same points everywhere', async (w) => (await has(w, '.option.is-right')) && (await shown(w)) === wanted)
    if (n === 1 || n === 30) await shots(host, `steep-reveal-${n}`)
    await click(director, '[data-act=next]')
  }
  await everyone('the ranking', (w) => js(w, `document.querySelectorAll('.ranking').length === 2`))
  const average = (team) => { const of = playing.filter((i) => plan[i] === team); return of.reduce((sum, i) => sum + score[i], 0) / of.length }
  assert.deepEqual(await js(host, `[...document.querySelectorAll('.ranks > .ranking output')].map((o) => o.textContent)`), [0, 1, 2, 3].map(average).sort((a, b) => b - a).map((x) => x.toFixed(1).replace('.', ',').replace('-', '−')))
  assert.deepEqual(await js(host, `[...document.querySelectorAll('.ranks section output')].map((o) => Number(o.textContent.replace('−', '-')))`), Object.values(score).sort((a, b) => b - a))
  await shots(host, 'steep-over')
  await click(director, '[data-act=again]')
  await everyone('back in the setup with the same teams', (w) => js(w, `document.querySelectorAll('.team .member').length === 9`))
  await click(director, '[data-do=stop]')
  await everyone('back in the lobby', async (w) => (await text(w)).includes('In der Lobby'))
}

/** Webcams that move, without Chromium's fake camera. */
async function moving(wins) {
  for (const [i, w] of wins.entries()) {
    await js(w, `navigator.mediaDevices.getUserMedia = async () => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 180
      const g = c.getContext('2d'); let n = 0
      setInterval(() => { n++; g.fillStyle = 'hsl(${i * 40} 40% 35%)'; g.fillRect(0, 0, 320, 180); g.fillStyle = '#edc'; g.beginPath(); g.arc(160 + 60 * Math.sin(n / 9), 90, 45, 0, 7); g.fill() }, 66)
      return c.captureStream(15)
    }; 0`)
    await click(w, '[data-do=cam]')
    await sleep(700)
  }
}

/** Writes on the own canvas with real mouse events. */
const draw = async (w, text, size = 260, pause = 4) => {
  const { x, y, scale } = await js(w, `(() => { const r = document.querySelector('[data-pad]').getBoundingClientRect(); return { x: r.x, y: r.y, scale: r.width / 2000 } })()`)
  const send = (type, [a, b]) => w.webContents.sendInputEvent({ type, x: Math.round(x + a * scale), y: Math.round(y + b * scale), button: 'left', clickCount: 1, ...(type === 'mouseMove' && { modifiers: ['leftButtonDown'] }) })
  for (const line of write(text, 120, 300, size, text.length)) {
    send('mouseDown', line[0])
    for (const point of line.slice(1)) { send('mouseMove', point); await sleep(pause) }
    send('mouseUp', line.at(-1))
  }
}
/** How much is written on a canvas. */
const amount = (w, sel) => js(w, `(() => { const c = document.querySelector('${sel}'); return c ? c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((n, v, i) => n + (i % 4 === 3 && v > 127), 0) / c.width / c.height : -1 })()`)
/** Counts what a window sends to others. */
const counting = (w) => js(w, `window.sent = { bytes: 0, count: 0, most: 0 }; if (!window.plain) { window.plain = RTCDataChannel.prototype.send; RTCDataChannel.prototype.send = function (m) { const n = m.byteLength ?? m.size ?? new Blob([m]).size; sent.bytes += n; sent.count++; sent.most = Math.max(sent.most, n); return plain.call(this, m) } }; 0`)

/** Eingeschult: ten windows really draw, one spies, one drops out and comes back, seven go out, two play the finale. */
async function school() {
  const { host, wins, add } = await open(10, 'eingeschult')
  await Promise.all(wins.map(counting))
  const seats = await Promise.all(names.map(async (n) => (await row(host, n)).split('|')[0]))
  const director = wins[2]
  await click(host, `.tile[data-key="${seats[2]}"] .pick`)
  for (const w of [host, director, wins[4]]) {
    await click(w, '[data-do=cam]')
    await sleep(700)
  }
  await begin(host, wins, '.options-page')
  assert.equal(await has(host, '[data-act=begin]'), false, 'only the director starts')
  await shots(director, 'school-setup')
  const everyone = async (what, check, of = wins) => until(what, async () => (await Promise.all(of.map(check))).every(Boolean))
  const many = (w, sel) => js(w, `document.querySelectorAll(${JSON.stringify(sel)}).length`)
  await click(director, '[data-act=begin]')
  await everyone('the first class', async (w) => (await inner(w, '.is-arrival h2')) === 'Klasse 1')

  const all = [0, 1, 3, 4, 5, 6, 7, 8, 9]
  const words = { 0: 'FUCHS', 1: 'WOLKE', 3: 'DREI', 4: 'HAUS', 5: 'BAUM', 6: 'NEUN', 7: 'JUNI', 8: 'GELB', 9: 'ZUG' }
  const stays = [0, 4]
  for (let n = 1; n <= 5; n++) {
    const playing = n <= 3 ? all : stays
    await everyone(`question ${n}`, async (w) => (await inner(w, '.phase')).endsWith(`Frage ${n} von 52`) && (await has(w, '.blackboard .timer')))
    assert.equal(new Set(await Promise.all(wins.map((w) => inner(w, '.chalk h2')))).size, 1, 'the same question everywhere')
    assert.deepEqual(await Promise.all(wins.map((w) => many(w, '.answer'))), wins.map((w) => Number(w === director)), 'only the director has the solution')
    assert.equal((await Promise.all(wins.map((w) => has(w, '[data-pad]')))).filter(Boolean).length, playing.length)
    if (n === 1) {
      const busy = Promise.all(playing.map((i) => draw(wins[i], words[i], 260, 40)))
      await until('the others see pens', async () => (await many(wins[9], '.strip .mark.is-writing')) >= 5)
      await busy
      await until('the director sees nine canvases', async () => (await many(director, '.sheet canvas[data-ink]')) === 9)
      assert.deepEqual(await Promise.all(wins.filter((w) => w !== director).map((w) => many(w, '[data-ink]'))), all.map(() => 0), 'nobody else has one')
      await shots(wins[1], 'school-writing')
      await shots(director, 'school-director')

      await click(host, '[data-do=adjust]')
      await click(host, `[data-act=spy][data-id="${seats[1]}"]`)
      await until('the spy has a snapshot', async () => (await amount(host, '.peek canvas')) > 0.005)
      await everyone('everyone sees who spies', async (w) => (await inner(w, '.flash')) === 'Annegret spickt')
      assert.equal(await inner(director, '.peeked'), 'bei Björn')
      for (const w of wins) if (w !== director) assert.equal(await has(w, '.peeked'), false, 'on whom is a secret')
      const seen = await amount(host, '.peek canvas')
      await draw(wins[1], 'IIIIIII', 500)
      await sleep(600)
      assert.equal(await amount(host, '.peek canvas'), seen, 'the snapshot stays as it was')
      assert.deepEqual(await Promise.all(wins.filter((w) => w !== director).map((w) => many(w, '[data-ink]'))), all.map((i) => Number(i === 0)))
      await shots(host, 'school-spy')

      const before = await amount(wins[5], '[data-pad]')
      await click(wins[5], '[data-do=undo]')
      await until('undo takes a line away', async () => (await amount(wins[5], '[data-pad]')) < before)
      const mine = await amount(wins[5], '[data-pad]')
      await sleep(400)
      wins[5].destroy()
      await until('a player is offline', () => has(host, `.tile[data-key="${seats[5]}"].is-away`))
      await add(5)
      await until('back with the own canvas', async () => Math.abs((await amount(wins[5], '[data-pad]')) - mine) < mine * 0.03)
      await counting(wins[5])

      await click(wins[9], '[data-act=done]')
      await until('a check mark', () => has(host, `.tile[data-key="${seats[9]}"] .mark.is-done`))
      await click(wins[9], '[data-act=goon]')
      await until('taken back', async () => !(await has(host, `.tile[data-key="${seats[9]}"] .mark.is-done`)))
    } else await Promise.all(playing.slice(1).map((i) => draw(wins[i], words[i])))
    if (n === 2) await click(director, '[data-act=close]')
    else for (const i of playing) await click(wins[i], '[data-act=done]')

    await everyone('all canvases at once', async (w) => (await many(w, '.sheets.is-open .sheet')) === playing.length)
    await everyone('with what was written', async (w) => (await many(w, '.sheet canvas')) === playing.length && (await js(w, `[...document.querySelectorAll('.sheet canvas')].filter((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean)).length`)) === playing.length - Number(n > 1))
    assert.equal(await has(host, '.written, .answer'), false)
    if (n === 1) await shots(host, 'school-marking')
    await click(director, '[data-act=solve]')
    await everyone('the solution on the board', (w) => has(w, '.written'))
    for (const i of playing) await click(director, `.verdict.${n > 3 || stays.includes(i) ? 'right' : 'wrong'}[data-id="${seats[i]}"]`)
    await everyone('the marks and the lives', async (w) => (await many(w, '.sheet.is-right, .sheet.is-wrong')) === playing.length && (await many(w, '.sheets .sixes b')) === (n > 3 ? 0 : 7 * n))
    if (n === 1 || n === 3) await shots(n === 1 ? director : wins[9], `school-marked-${n}`)
    if (n === 5) break
    await click(director, '[data-act=next]')
    if (n === 4) {
      await everyone('the next class', async (w) => (await inner(w, '.is-arrival h2')) === 'Klasse 2')
      await shots(wins[9], 'school-class')
    }
  }
  await shots(wins[9], 'school-out')

  await click(director, '[data-act=finale]')
  if (!(await has(host, '.is-finale'))) await click(director, '[data-act=finale]')
  await everyone('the finale', (w) => has(w, '.is-finale .duo'))
  const asked = []
  for (const hits of [15, 12]) {
    await until('the finalist can start', () => has(director, '[data-act=go]'))
    await click(director, '[data-act=go]')
    for (let n = 0; n < 20; n++) {
      await until(`finale question ${n + 1}`, async () => (await many(director, '.beads .is-yes, .beads .is-no')) === n && (await has(director, '[data-act=right]')))
      asked.push(await inner(director, '.chalk h2'))
      if (n === 10) {
        await everyone('question, clock and right answers', async (w) => (await inner(w, '.chalk h2')) === asked.at(-1) && (await inner(w, '.tally strong')) === '10' && (await has(w, '.blackboard .timer')))
        assert.equal(await has(host, '.answer'), false)
        await shots(hits === 15 ? wins[9] : director, `school-finale-${hits}`)
      }
      await click(director, `[data-act=${n < hits ? 'right' : 'wrong'}]`)
    }
    await everyone('the turn is over', async (w) => (await inner(w, '.chalk h2')).endsWith(`${hits} von 20 richtig`))
    await click(director, '[data-act=next]')
  }
  assert.equal(new Set(asked).size, 40, 'everyone gets other questions')
  await everyone('the ranking', (w) => has(w, '.ranking'))
  assert.deepEqual(await js(host, `[...document.querySelectorAll('.ranking output')].map((o) => o.textContent)`), ['15 richtig', '12 richtig', ...Array(7).fill('Klasse 1, Frage 3')])
  assert.deepEqual(await js(host, `[...document.querySelectorAll('.ranking b')].map((o) => o.textContent)`), ['1.', '2.', ...Array(7).fill('3.')])
  await shots(host, 'school-over')
  const sent = await Promise.all(wins.map((w) => js(w, 'sent')))
  console.log(`ok   the largest message had ${Math.max(...sent.map((s) => s.most))} bytes`)
  assert.ok(sent[0].count > 500 && sent.every((s) => s.most <= 16300), JSON.stringify(sent))
  await click(director, '[data-act=again]')
  await everyone('back in the setup', (w) => has(w, '.options-page'))
  await click(director, '[data-do=stop]')
  await everyone('back in the lobby', async (w) => (await text(w)).includes('In der Lobby'))
}

/** What the host sends and how smoothly it draws while nine people write without a break, with nine webcams. Not part of `npm run e2e`. */
async function ink() {
  const { host, wins } = await open(10, 'eingeschult')
  const seats = await Promise.all(names.map(async (n) => (await row(host, n)).split('|')[0]))
  await moving(wins.slice(0, 9))
  await until('9 pictures play in all 10 windows', async () => (await Promise.all(wins.map(playing))).every((n) => n === 9), 40_000)
  await Promise.all(wins.map(counting))
  host.setAlwaysOnTop(true)
  host.showInactive()
  await js(host, `window.gaps = []; { let last = performance.now(); const f = (t) => { gaps.push(t - last); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f) }; 0`)
  for (const lead of [0, 2]) {
    await click(host, `.tile[data-key="${seats[lead]}"] .pick`)
    await begin(host, wins, '.options-page')
    await click(wins[lead], '[data-act=begin]')
    await until('the question', () => has(host, '.blackboard .timer'))
    const writers = wins.filter((_, i) => i !== lead)
    await Promise.all(wins.map(counting))
    await js(host, 'gaps.length = 0')
    const since = Date.now()
    await Promise.all(writers.map(async (w) => { while (Date.now() - since < 20_000) await draw(w, 'MAXIMILIAN', 180, 15) }))
    const seconds = (Date.now() - since) / 1000
    const g = (await js(host, 'gaps.slice(2)')).sort((a, b) => a - b)
    const at = (p) => g[Math.floor((g.length - 1) * p)].toFixed(1)
    const rate = (s) => `${(s.bytes / seconds / 1024).toFixed(1)} KB/s in ${(s.count / seconds).toFixed(0)} messages, largest ${s.most}`
    const [out, ...guests] = await Promise.all(wins.map((w) => js(w, 'sent')))
    console.log(`host ${lead ? 'writes' : 'directs'}, ${seconds.toFixed(0)} s\n  sends ${rate(out)}\n  gets ${rate({ bytes: guests.reduce((n, s) => n + s.bytes, 0), count: guests.reduce((n, s) => n + s.count, 0), most: Math.max(...guests.map((s) => s.most)) })}\n  ${g.length} frames, median ${at(0.5)} ms, 95 % ${at(0.95)}, 99 % ${at(0.99)}, longest ${at(1)}`)
    while (!(await has(wins[lead], '.ranking'))) { await js(wins[lead], `document.querySelector('[data-act=end]')?.click()`); await sleep(300) }
    await click(wins[lead], '[data-do=stop]')
    await until('back in the lobby', async () => (await text(host)).includes('In der Lobby'))
  }
}

/** Stadt Land Fluss: three people, three rounds, real typing while everything around it changes. */
async function words() {
  const { host, wins, add } = await open(1, 'stadtlandfluss')
  // One after the other: the checks below count on the order of the seats.
  for (const i of [1, 2]) {
    await add(i)
    await until(`${i + 1} people`, async () => (await table(host)).split('\n').length === i + 1)
  }
  await until('the same table everywhere', () => same(wins))
  await begin(host, wins, '.picker')
  await js(host, `for (let i = 0; i < 3; i++) setTimeout(() => document.querySelector('[data-act=places]').click(), i * 400); 0`)
  await until('three places', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.places > li').length`)))).every((n) => n === 3))
  await js(wins[1], `document.querySelector('[name=search]').focus()`)
  await wins[1].webContents.insertText('klassenz')
  await until('the list is filtered', () => js(wins[1], `document.querySelectorAll('.topicpick').length === 1`))
  assert.equal(await js(host, `document.querySelectorAll('.topicpick').length`) > 20, true, 'only for the one who searches')
  await click(host, '[data-act=rounds][data-value="3"]')
  await sleep(500)
  assert.deepEqual(await js(wins[1], `[document.activeElement.name, document.activeElement.value]`), ['search', 'klassenz'])
  await click(wins[1], '.topicpick')
  await until('the pick is there for everyone', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.place').length`)))).every((n) => n === 1))
  await shots(wins[1], 'words-search')
  await click(host, '[data-act=shuffle]')
  await until('all places are full', () => has(host, '[data-act=begin]:not(:disabled)'))
  await click(host, '[data-act=begin]')
  await until('the reel runs everywhere', async () => (await Promise.all(wins.map((w) => has(w, '.reel')))).every(Boolean))

  const key = async (w, keyCode) => { for (const type of keyCode === 'Tab' ? ['keyDown', 'keyUp'] : ['keyDown', 'char', 'keyUp']) w.webContents.sendInputEvent({ type, keyCode }); await sleep(120) }
  const field = (w) => js(w, `[document.activeElement.name ?? document.activeElement.tagName, document.activeElement.value, document.activeElement.selectionStart]`)
  const fields = (w) => js(w, `[...document.querySelectorAll('.fields input')].map((i) => i.value)`)
  const letters = new Set()
  for (let n = 1; n <= 3; n++) {
    await until(`the reel of round ${n} everywhere`, async () => (await Promise.all(wins.map((w) => has(w, '.reel')))).every(Boolean))
    // Watches the window of the reel until it is gone: which letter stood in the middle at the end, and for how long?
    const reels = await Promise.all(wins.map((w) => js(w, `new Promise((done) => {
      let last = '', since = 0
      const look = () => {
        const box = document.querySelector('.reel div')
        if (!box) return done({ last, rest: Math.round(performance.now() - since), entries })
        const b = box.getBoundingClientRect()
        const at = [...box.querySelectorAll('b')].find((e) => Math.abs(e.getBoundingClientRect().top - b.top) < b.height / 2)?.textContent
        if (at !== last) { last = at; since = performance.now() }
        setTimeout(look, 20)
      }
      const entries = [...document.querySelectorAll('.reel b')].map((e) => e.textContent).join('')
      look()
    })`)))
    await until(`the letter of round ${n} everywhere`, async () => (await Promise.all(wins.map((w) => has(w, '.sheet')))).every(Boolean))
    const shown = await Promise.all(wins.map((w) => inner(w, '.signal .letter')))
    assert.equal(new Set(shown).size, 1)
    const L = shown[0]
    for (const r of reels) assert.deepEqual([r.last, r.entries.at(-1), r.entries.length, new Set(r.entries).size], [L, L, 23, 23], 'the reel ends on the real letter')
    console.log(`ok   round ${n}: the reel ends on ${L} in all windows and rests ${reels.map((r) => r.rest).join(', ')} ms`)
    letters.add(L)
    for (const w of wins) assert.equal((await field(w))[0], 'answer-0', 'the first field has the focus')
    const w = wins[1]
    if (n === 1) {
      await w.webContents.insertText(`${L}abd`)
      await js(w, `document.activeElement.setSelectionRange(3, 3)`)
      await w.webContents.insertText('c')
      // Someone else fills a field and the clock ticks.
      await wins[2].webContents.insertText(`${L}onnenblume`)
      await until('the count of the others changes', async () => (await js(w, `document.querySelector('.strip').innerText`)).match(/1 von 3/g)?.length === 2)
      await sleep(1500)
      assert.deepEqual(await field(w), ['answer-0', `${L}abcd`, 4], 'text, focus and cursor stay')
      assert.ok(!(await js(w, 'document.body.innerHTML')).includes('onnenblume'), 'nobody sees the words of others')
      await key(w, 'Enter')
      assert.equal((await field(w))[0], 'answer-1')
      await w.webContents.insertText(`${L}zwei`)
      await key(w, 'Tab')
      assert.equal((await field(w))[0], 'answer-2')
      await shots(w, 'words-write')
      await sleep(600)
      w.destroy()
      await until('the lost player is marked', () => has(host, '.strip .is-away'))
      await add(1)
      await until('and is back with everything typed so far', async () => (await has(wins[1], '.sheet')) && (await fields(wins[1])).join() === `${L}abcd,${L}zwei,`)
    }
    const v = wins[1]
    assert.equal(await js(v, `document.querySelector('.sheet').checkValidity()`), false)
    for (let i = 0; i < 3; i++) {
      await js(v, `document.querySelector('[name=answer-${i}]').select()`)
      await v.webContents.insertText(i ? `${L}wort${i}` : 'the ' + `${L}onnenblume`)
    }
    if (n > 1) await wins[2].webContents.insertText(`${L}onnenblume`)
    // Host leaves the first field and writes one that starts wrong.
    await js(host, `document.querySelector('[name=answer-1]').focus()`)
    await host.webContents.insertText('§falsch')
    await sleep(500)
    await click(v, '.sheet button')
    await until('five last seconds', async () => (await Promise.all(wins.map((x) => inner(x, '.sheet button')))).every((t) => /gestoppt/.test(t)))
    await until('the review everywhere', async () => (await Promise.all(wins.map((x) => js(x, `document.querySelectorAll('.reply').length`)))).every((c) => c === 3))
    assert.deepEqual(await Promise.all(wins.map((x) => inner(x, '.review .letter'))), [L, L, L])
    const points = (x) => js(x, `[...document.querySelectorAll('.reply .state output')].map((o) => +o.textContent)`)
    assert.deepEqual(await points(host), [0, 5, 5])
    if (n === 1) {
      const [, , third] = await js(host, `[...document.querySelectorAll('.reply')].map((r) => r.dataset.key)`)
      for (const x of [host, wins[1]]) await click(x, `[data-act=doubt][data-id="${third}"]`)
      await until('doubts count at once', async () => (await points(wins[2])).join() === '0,20,0')
      await shots(host, 'words-review')
      await click(host, `[data-act=doubt][data-id="${third}"]`)
      await until('and can be taken back', async () => (await points(wins[2])).join() === '0,5,5')
    }
    for (let c = 1; c <= 3; c++) {
      await click(host, '[data-act=next]')
      await until('on', async () => c === 3 ? has(wins[2], '.ranking') : (await inner(wins[2], '.phase')).includes(`Kategorie ${c + 1} von 3`))
      if (c === 1) assert.deepEqual(await points(host), [0, 20, 0])
    }
    if (n < 3) await click(host, '[data-act=next]')
  }
  assert.equal(letters.size, 3)
  await until('the same end everywhere', async () => new Set(await Promise.all(wins.map((w) => js(w, `document.querySelector('.ranking').innerText`)))).size === 1)
  assert.deepEqual(await js(host, `[...document.querySelectorAll('.ranking output')].map((o) => +o.textContent)`), [135, 15, 0])
  await shots(host, 'words-over')
  await click(host, '[data-act=again]')
  await until('the same places again', async () => (await Promise.all(wins.map((w) => js(w, `document.querySelectorAll('.place').length`)))).every((n) => n === 3))
  assert.deepEqual(await Promise.all(wins.map(backText)), ['Zurück', 'off', 'off'], 'only the host can take everyone back')
  await goBack(host)
  await until('the host is asked first', async () => (await backText(host)) === 'Alle zur Lobby?')
  await goBack(host)
  await until('back in the lobby everywhere', async () => (await Promise.all(wins.map(text))).every((t) => t.includes('In der Lobby')))
}

// Can two PCs without any direct path still talk? Forces everything through the TURN servers.
/** Volume, camera, motion and fullscreen in the settings, on the start page. No lobby needed. */
async function settings() {
  const w = await first
  await ready(w)
  // Listens in front of the loudspeakers, whatever part of the app connects to them.
  const listen = () => js(w, `(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        window.ears ??= new AnalyserNode(this.context, { fftSize: 32768 })
        connect.call(this, window.ears)
      }
      return connect.call(this, to, ...rest)
    }
  })()`)
  const loudest = () => js(w, `(async () => {
    const heard = new Float32Array(32768)
    let max = 0
    for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 100)); window.ears?.getFloatTimeDomainData(heard); max = Math.max(max, ...heard.map(Math.abs)) }
    return max
  })()`)
  // The level glides there in 30 ms, and letting go of the slider plays the sound.
  const slide = (name, value) => js(w, `(async () => { const i = document.querySelector('[name=level-${name}]'); i.value = ${value}; i.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 100)); i.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const silence = () => sleep(1500)
  await listen()
  await click(w, '[popovertarget=settings]')
  await until('the settings are open', () => has(w, '#settings:popover-open'))
  await shots(w, 'settings')
  await slide('effects', 100)
  const full = await loudest()
  assert.ok(full > 0.1 && full < 0.25, `100 % is as loud as before: ${full}`)
  await silence()
  await slide('effects', 50)
  const half = await loudest()
  assert.ok(half > full * 0.15 && half < full * 0.35, `50 % is clearly quieter: ${half} of ${full}`)
  await silence()
  await slide('effects', 0)
  assert.equal(await loudest(), 0, 'nothing at 0 %')
  await slide('voice', 100)
  await until('the narrator speaks', async () => (await loudest()) > 0.02)
  await slide('voice', 100)
  await sleep(200)
  await click(w, '[name=muted]')
  await sleep(1000)
  assert.equal(await loudest(), 0, 'muting reaches a voice that is speaking')
  await slide('all', 100)
  assert.equal(await js(w, `document.querySelector('[name=muted]').checked`), false, 'moving a slider ends the silence')
  console.log(`ok   volume: ${full.toFixed(3)} at 100 %, ${half.toFixed(3)} at 50 %, silence at 0 % and muted`)

  const moves = () => js(w, `(() => { const b = document.createElement('button'); document.body.append(b); const t = getComputedStyle(b).transitionProperty; b.remove(); return t })()`)
  assert.match(await moves(), /transform/)
  await click(w, '[name=less-motion]')
  assert.equal(await moves(), 'opacity')
  await until('the cameras are listed', () => js(w, `document.querySelectorAll('[name=camera] option').length > 1`))
  await click(w, '[data-do=preview]')
  await until('the camera preview runs', () => js(w, `document.querySelector('#preview')?.videoWidth > 0`))
  await js(w, `window.track = document.querySelector('#preview').srcObject.getTracks()[0]; const s = document.querySelector('[name=camera]'); s.value = s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true }))`)
  await until('another camera stops the one before', () => js(w, `track.readyState === 'ended' && document.querySelector('#preview')?.srcObject.active`))
  await js(w, `window.track = document.querySelector('#preview').srcObject.getTracks()[0]`)
  await shots(w, 'settings-camera')

  await click(w, '#settings [popovertargetaction=hide]')
  await until('closing the settings stops the camera', () => js(w, `track.readyState === 'ended' && !document.querySelector('#settings:popover-open')`))
  await click(w, '.edge')
  await until('the tab opens the friends', () => has(w, '#friends:popover-open'))
  await shots(w, 'friends-empty')
  await mouse(w, '.edge', 'mouseMove', 'mouseDown', 'mouseUp')
  await until('and closes them', async () => !(await has(w, '#friends:popover-open')))

  // Last, because capturing a window hangs once it was shown and hidden again.
  w.setContentSize(1280, 720)
  w.show()
  w.focus()
  await until('a window that does not fill the screen', () => js(w, `!document.querySelector('[name=fullscreen]').checked`))
  await click(w, '[popovertarget=settings]')
  await click(w, '[name=fullscreen]')
  await until('the switch enters fullscreen', async () => w.isFullScreen() && (await js(w, `document.querySelector('[name=fullscreen]').checked`)))
  await sleep(800)
  for (const type of ['keyDown', 'keyUp']) w.webContents.sendInputEvent({ type, keyCode: 'F11' })
  await until('F11 moves the switch back', async () => !w.isFullScreen() && !(await js(w, `document.querySelector('[name=fullscreen]').checked`)))
  w.hide()

  await js(w, `localStorage['level-all'] = 'kaputt'; localStorage['level-voice'] = '35'`)
  w.webContents.reload()
  await until('everything is still set after a restart, broken values are not', () => js(w, `['all', 'effects', 'voice'].map((n) => document.querySelector('[name=level-' + n + ']').value).join() === '100,0,35' && document.querySelector('[name=less-motion]').checked`).catch(() => false))
  assert.equal(await moves(), 'opacity')
}

async function relay() {
  const force = `(() => { const R = RTCPeerConnection; window.RTCPeerConnection = class extends R { constructor(c) { super({ ...c, iceTransportPolicy: 'relay' }) } } })()`
  const host = await first
  await ready(host)
  await js(host, force)
  await enter(host, 'Host', 0)
  await until('lobby opens', () => code(host))
  const guest = createWindow()
  await ready(guest)
  await js(guest, force)
  await enter(guest, 'Gast', 1, await code(host))
  try {
    await until('guest joins through TURN only', () => code(guest), 40_000)
  } finally {
    const text = await diagnose(guest)
    writeFileSync(path.join(OUT, 'diagnose-relay.txt'), text)
    console.log(text)
  }
}

/** Frame times of one visible window with 9 live pictures, while 9 more windows run on the same PC. Uses the GPU, so the cameras are drawn. */
async function frames() {
  const { host, wins } = await open(10, 'wackelkandidat')
  const seats = await Promise.all(names.map(async (n) => (await row(host, n)).split('|')[0]))
  await moving(wins.slice(0, 9))
  await until('9 pictures play in all 10 windows', async () => (await Promise.all(wins.map(playing))).every((n) => n === 9), 40_000)
  await click(host, `.tile[data-key="${seats[2]}"] .pick`)
  await until('start button for the host', () => js(host, `!!document.querySelector('[data-do=start]')`))
  // An occluded window draws no frames.
  host.setAlwaysOnTop(true)
  host.showInactive()
  await click(host, '[data-do=start]')
  await sleep(1500)
  await js(host, `window.gaps = []; { let last = performance.now(); const f = (t) => { gaps.push(t - last); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f) }; 0`)
  const measure = async (what, run) => {
    await js(host, 'gaps.length = 0')
    await run()
    const g = (await js(host, 'gaps.slice(2)')).sort((a, b) => a - b)
    const at = (p) => g[Math.floor((g.length - 1) * p)].toFixed(1)
    console.log(`${what}: ${g.length} frames, median ${at(0.5)} ms, 95 % ${at(0.95)}, 99 % ${at(0.99)}, longest ${at(1)}, over 33 ms: ${g.filter((x) => x > 33.4).length}`)
    assert.ok(g.length > 60 && Number(at(0.99)) < 33.4, `${what} stutters`)
  }
  const press = (a) => js(wins[2], `document.querySelector('[data-act=${a}]:not(:disabled)')?.click()`)
  await measure('quiet', () => sleep(6000))
  await measure('27 questions, tiles light up', async () => {
    for (let i = 0; i < 27; i++) for (const a of ['next', i % 3 ? 'right' : 'wrong']) { await press(a); await sleep(250) }
  })
  await press('next')
  await until('vote is open', () => js(host, `!!document.querySelector('.vote')`))
  await measure('vote and heart loss', async () => {
    for (const w of wins.filter((_, i) => i !== 2)) { await js(w, `document.querySelector('.vote')?.click()`); await sleep(200) }
    // The ninth vote closes it.
    await until('votes are counted', () => js(host, `!!document.querySelector('.votes')`))
    await sleep(4500)
  })
}

/** Three people with a profile each find each other without a code. */
async function friends() {
  // Stays, because the app ends with its last window.
  await (await first).loadURL('about:blank')
  /** Starts the app of one person. Closing and opening it again is a restart. */
  const start = async (who) => {
    const own = session.fromPartition(`persist:${who}`)
    if (!own.protocol.isProtocolHandled('app')) own.protocol.handle('app', (r) => {
      const { pathname } = new URL(r.url)
      return /^\/(index|assets)/.test(pathname) ? net.fetch(pathToFileURL(path.join(import.meta.dirname, '../dist', decodeURIComponent(pathname))).href) : new Response(null, { status: 404 })
    })
    const w = new BrowserWindow({ show: false, width: 1440, height: 810, useContentSize: true, webPreferences: { partition: `persist:${who}`, backgroundThrottling: false } })
    await w.loadURL('app://couchrunde/index.html')
    await js(w, `(() => { const i = document.querySelector('#name'); i.value = '${who}'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.edge').click() })()`)
    return w
  }
  /** One line for each person in the friends panel: group, name, what they do, buttons. */
  const list = (w) => js(w, `[...document.querySelectorAll('#friends section li')].map((l) => [l.closest('section').dataset.key, l.querySelector('strong').textContent, l.querySelector('small').textContent, [...l.querySelectorAll('.does button')].map((b) => b.dataset.do).join()].join('|'))`)
  const line = async (w, who) => (await list(w)).find((l) => l.split('|')[1] === who) ?? ''
  const sees = (w, who, what, ms = 100_000) => until(`${who}: ${what}`, async () => (typeof what === 'string' ? (await line(w, who)).includes(what) : what.test(await line(w, who))), ms)
  /** Without this a picture shows things on their way in. */
  const still = (w) => until('nothing moves', () => js(w, `!document.getAnimations().some((a) => a.playState === 'running' && a.effect.getTiming().iterations === 1)`))
  const press = (w, who, what) => js(w, `[...document.querySelectorAll('#friends li')].find((l) => l.querySelector('strong').textContent === '${who}').querySelector('[data-do=${what}]').click()`)
  const tagOf = async (w) => {
    assert.match(await js(w, `document.querySelector('.mytag output').textContent`), /•/, 'the own tag is hidden')
    await click(w, '[data-do=show-tag]')
    const tag = await js(w, `document.querySelector('.mytag output').textContent`)
    await click(w, '[data-do=show-tag]')
    return tag
  }
  const add = (w, tag) => js(w, `(() => { const i = document.querySelector('#friend-tag'); i.value = '${tag}'; i.dispatchEvent(new Event('input', { bubbles: true })); i.form.requestSubmit(); return document.querySelector('#friend-error')?.textContent })()`)
  const toggle = (w, name) => click(w, `[name=${name}]`)
  const players = async (w) => (await table(w)).split('\n').map((r) => r.split('|')[1]).join()

  let [a, b, c] = await Promise.all(['Anna', 'Ben', 'Maximilian-Pauls'].map(start))
  const C = 'Maximilian-Pauls'
  const [A, B, tagC] = await Promise.all([a, b, c].map(async (w) => {
    await until('a tag', () => has(w, '.mytag'))
    return tagOf(w)
  }))
  assert.match(A, /^#[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  const second = await start('Anna')
  await until('the second window says where the list is', async () => (await text(second)).includes('In einem anderen Fenster offen'))
  second.destroy()

  // By tag.
  assert.match(await add(a, B.slice(0, 6)), /nicht vollständig/)
  assert.match(await add(a, A), /eigener Tag/)
  await add(a, B.toLowerCase().replace(/[#-]/g, ''))
  await sees(b, 'Anna', 'Anfragen')
  await shot(b, 'friends-request', 1100, 660)
  assert.ok(await has(b, '.edge .news'))
  await press(b, 'Anna', 'request-yes')
  await sees(a, 'Ben', /^Online.*Online/)
  await sees(b, 'Anna', /^Online.*Online/)
  assert.match(await add(a, B), /schon Freunde/)

  // A request while the other one is away, through a restart, and a no.
  c.destroy()
  await add(a, tagC)
  await sees(a, tagC, 'Ausstehend')
  a.destroy()
  await sees(b, 'Anna', 'Zuletzt online: heute')
  a = await start('Anna')
  await sees(a, tagC, 'Ausstehend')
  await sees(a, 'Ben', /^Online/)
  c = await start(C)
  await sees(c, 'Anna', 'Anfragen')
  await press(c, 'Anna', 'request-no')
  await until('the request is gone', async () => !(await text(a)).includes(tagC) && !(await line(a, tagC)))
  assert.deepEqual(await list(c), [])

  // Into an open lobby without a code.
  await js(a, `document.querySelector('form[data-form=create] button').click()`)
  await until('Anna has a lobby', () => code(a))
  await sees(b, 'Anna', /Offene Lobby.*1 von 10.*join-friend/)
  await shot(b, 'friends-open', 1280, 720)
  await press(b, 'Anna', 'join-friend')
  await until('Ben is in', async () => (await code(b)) === (await code(a)))
  await sees(a, 'Ben', 'In deiner Lobby')

  // By code, and friends over the button on the tile.
  await enter(c, C, 2, await code(a))
  await until('all three see each other', async () => (await Promise.all([b, c].map(players))).every((p) => p === `Anna,Ben,${C}`))
  await still(b)
  await shot(b, 'friends-tiles', 1100, 660)
  await js(b, `document.querySelector('.tile [data-do=add-friend]').click()`)
  await sees(c, 'Ben', 'Anfragen')
  await js(c, `[...document.querySelectorAll('.tile')].find((t) => t.textContent.includes('Ben')).querySelector('[data-do=add-friend]').click()`)
  await sees(b, C, 'In deiner Lobby')
  assert.equal(await js(b, `[...document.querySelectorAll('.tile')].filter((t) => t.querySelector('[data-do=add-friend]')).length`), 0)

  // A closed lobby, and an invitation into it.
  await toggle(a, 'open')
  await click(b, '[data-do=leave]')
  await until('Ben is out', async () => !(await code(b)))
  await sees(b, 'Anna', /^Online.*In einer Lobby\|$/)
  await press(a, 'Ben', 'invite')
  await until('the invitation shows', () => has(b, '.invite'))
  await still(b)
  await shots(b, 'friends-invite')
  await js(b, `document.querySelector('.invite [data-do=invite-no]').click()`)
  await until('the no arrives', async () => (await js(a, `document.querySelector('#friends [data-do=invite]')?.textContent`)) === 'Einladen')
  await press(a, 'Ben', 'invite')
  await until('the invitation shows again', () => has(b, '.invite'))
  // With the code, so the invitation stays unanswered.
  await enter(b, 'Ben', 1, await code(a))
  await until('Ben is in again', async () => (await code(b)) === (await code(a)))

  // Somebody the host removed.
  await toggle(a, 'open')
  const room = await code(a)
  await kick(a, await js(a, `[...document.querySelectorAll('.roster [data-do=kick]')].find((k) => k.ariaLabel.startsWith('Ben')).dataset.id`), 'friends-kick')
  await until('Ben is out', async () => !(await code(b)))
  await sees(b, 'Anna', /^Online.*In einer Lobby\|$/)
  await sleep(3000)
  await sees(b, 'Anna', /^Online.*In einer Lobby\|$/)

  // A running game does not care about the friends.
  await click(b, '.ended button')
  await until('the start page', () => has(b, '#name'))
  await enter(b, 'Ben', 1, room)
  await until('the code still works', async () => (await code(b)) === room)
  await choose(a, [a, b, c], 'steilkurve')
  await click(a, '.tile .pick:not(.add)')
  await begin(a, [a, b, c], '.options-page')
  const game = async () => [await js(a, `document.querySelector('main').className`), ...(await Promise.all([a, b, c].map(table)))]
  const before = await game()
  await sees(b, C, 'In deiner Lobby')
  await toggle(c, 'hidden')
  await sees(b, C, 'Offline')
  assert.deepEqual(await game(), before, 'the game goes on as before')
  assert.ok(await same([a, b, c]))
  await toggle(c, 'hidden')
  await sees(b, C, 'In deiner Lobby')
  await click(b, '[data-do=leave]')
  await until('Ben is out', () => has(b, 'form[data-form=create]'))
  await js(b, `document.querySelector('form[data-form=create] button').click()`)
  await until('Ben has a lobby', () => code(b))
  await press(b, 'Anna', 'invite')
  await until('only the badge', () => has(a, 'header .news'))
  assert.ok(!(await has(a, '.invite')))
  // From one lobby into the next, after a question.
  await js(a, `document.querySelector('#friends:popover-open') || document.querySelector('[popovertarget=friends]').click()`)
  await press(a, 'Ben', 'join-friend')
  await sees(a, 'Ben', 'Deine Lobby endet dann für alle.')
  await still(a)
  await shot(a, 'friends-change', 1280, 720)
  await press(a, 'Ben', 'join-friend')
  await until('Anna is at Ben’s', async () => (await code(a)) === (await code(b)))
  await until('the old lobby is over for the others', async () => !(await code(c)))

  // Removed while away.
  a.destroy()
  await sees(b, 'Anna', 'Offline')
  await click(b, '[data-do=edit-friends]')
  await press(b, 'Anna', 'unfriend')
  await press(b, 'Anna', 'unfriend')
  await until('Anna is gone at Ben’s', async () => !(await line(b, 'Anna')))
  a = await start('Anna')
  await sees(a, 'Ben', 'Offline')
  await until('Ben is gone at Anna’s', async () => !(await line(a, 'Ben')), 100_000)
  // A new tag is a new person.
  await click(a, '[data-do=new-tag]')
  await click(a, '[data-do=new-tag]')
  await until('a new tag', async () => (await has(a, '.mytag')) && (await tagOf(a)) !== A)
}

app.whenReady().then(async () => {
  try {
    await { lobby, ten, game, crews, hearts, wolves, higher, waves, words, steep, school, ink, settings, friends, relay, frames }[scenario]()
    console.log(`PASS ${scenario}`)
    app.exit(0)
  } catch (e) {
    console.error(`FAIL ${scenario}`, e)
    app.exit(1)
  }
})
