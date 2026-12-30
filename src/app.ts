import '@fontsource-variable/anybody/standard.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import './style.css'
import './ui/game.css'
import './games/werwoelfe/screen.css'
import './games/hoehertiefer/screen.css'
import './games/gleichewelle/screen.css'
import './games/stadtlandfluss/screen.css'
import './games/steilkurve/screen.css'
import { fromHsv, toHsv } from './games/punktewand/color.ts'
import { loadOwn, loadTasks } from './games/punktewand/own.ts'
import { paint } from './games/punktewand/paint.ts'
import type { PunktewandView } from './games/punktewand/rules.ts'
import { canBuzz } from './games/punktewand/screen.ts'
import type { Timer } from './games/game.ts'
import { games } from './games/registry.ts'
import { Cams } from './net/cams.ts'
import { log, report } from './net/log.ts'
import { cleanCode, CODE_LENGTH, isLook, LOOK, MAX_PLAYERS, MIN_PLAYERS, NAME_MAX } from './net/protocol.ts'
import type { LobbyView, Look, PlayerView, Profile } from './net/protocol.ts'
import { joinLobby, openLobby } from './net/session.ts'
import type { Events, Session } from './net/session.ts'
import { avatar, EXTRA_NAMES, FIGURE_NAMES, MOOD_NAMES } from './ui/avatar.ts'
import { countUp } from './ui/count.ts'
import { choiceOf } from './ui/choices.ts'
import type { Choice, Send, Setup } from './ui/choices.ts'
import { html, render } from './ui/dom.ts'
import { icons, logo } from './ui/icons.ts'
import { library } from './ui/library.ts'
import { hush, play, speak } from './ui/sounds.ts'
import { backButton, face, nameTag, roster, seats, secondsLeft } from './ui/table.ts'
import type { Table } from './ui/table.ts'
import type { Update } from './update.ts'

const COLOR_NAMES = ['Ziegelrot', 'Himmelblau', 'Senfgelb', 'Pflaume', 'Petrol', 'Rosa', 'Moosgrün', 'Nachtblau', 'Zimt', 'Schiefer']

const root = document.querySelector('#app')!
const store = localStorage
if (!store.token) store.token = crypto.randomUUID()

const saved = (part: keyof Look) => {
  const n = Number(store[part])
  return isLook(part, n) ? n : 0
}
const profile: Profile = {
  name: store.name ?? '',
  color: saved('color'),
  figure: saved('figure'),
  mood: saved('mood'),
  extra: saved('extra'),
  token: store.token,
}

let screen: 'home' | 'connecting' | 'lobby' | 'ended' = 'home'
let session: Session | null = null
let view: LobbyView | null = null
let you = ''
let reconnecting = false
let endedText = ''
let error: { at: 'name' | 'code' | 'home' | 'cam'; text: string } | null = null
let camBusy = false
let copied: 'code' | 'report' | null = null
let copiedTimer = 0
let adjusting = false
/** The narrator's last line, so none is played twice. */
let heard = 0
/** What the host is looking through. Everyone else is always in the lobby room. */
type Shelf = 'games' | null
let browsing: Shelf = null
/** The screens the host came through, and this player's own choices in the setup. The newest is last. */
let trail: Shelf[] = []
let picked: Choice[] = []
/** When a choice was taken back. */
let undoneAt = 0
let backAsked: 'stop' | 'leave' | null = null
let backTimer = 0
let leaveAsked = 0
/** What this player typed to filter a long list. */
let search = ''
/** The group of the long list this player looks at. */
let group = ''
/** Everyone starts to mix at the same grey. */
const GREY: Table['color'] = { h: 0, s: 0, v: 0.5, touched: false }
let color = GREY
let colorTimer = 0
/** The form that got the focus when it appeared. */
let form: HTMLFormElement | null = null
let draftTimer = 0
/** Whom the host is about to remove. */
let kickAsked: string | null = null
let kickTimer = 0
let arrived = 0
let update: Update = { version: '', percent: null, failed: false }

const cams = new Cams(() => draw())

const errorText = (at: string) =>
  error?.at === at && html`<p class="error" id="error-${at}" role="alert">${error.text}</p>`

const reportButton = () =>
  html`<button class="quiet" data-do="report">${copied === 'report' ? icons.check : icons.copy}<span>${copied === 'report' ? 'Diagnose kopiert' : 'Diagnose kopieren'}</span></button>`

/** One row of the avatar builder. Every choice shows the avatar as it would look with it. */
const choices = (part: keyof Look, title: string, names: string[]) => html`<fieldset class="parts">
  <legend>${title}</legend>
  <div>
    ${names.map(
      (name, i) => html`<label class="part c${part === 'color' ? i : profile.color} ${part === 'color' && 'swatch'}" title="${name}">
        <input type="radio" name="${part}" value="${i}" aria-label="${name}" ${i === profile[part] && html`checked`} />
        ${part !== 'color' && avatar({ ...profile, extra: 0, [part]: i })}
      </label>`,
    )}
  </div>
</fieldset>`

const updateButton = () =>
  update.version && html`${update.failed && html`<p class="error" role="alert">Das Update hat nicht geklappt. Versuch es noch einmal.</p>`}
    <button class="secondary yes update" data-do="update" ${update.percent !== null && html`disabled`}>${icons.restart}<span>${
      update.percent === null ? `Update auf ${update.version}` : update.percent < 100 ? `Update lädt … ${update.percent} %` : 'Startet gleich neu …'
    }</span></button>`

/** Opens once after the start. Later the button on the start page is enough. */
const updatePopup = () =>
  update.version && html`<div class="popup" id="update" popover role="dialog" aria-labelledby="update-title" tabindex="-1" autofocus>
    <h2 id="update-title">Update verfügbar</h2>
    <p>Streamer Games ${update.version} ist da. Zusammen spielen könnt ihr nur mit derselben Version.</p>
    ${updateButton()}
    <button class="quiet" popovertarget="update" popovertargetaction="hide">Später</button>
  </div>`

function homeScreen() {
  const busy = screen === 'connecting'
  const locked = busy || update.percent !== null
  return html`<main class="home" data-key="home">
    <section class="card builder" aria-label="Dein Avatar">
      <div class="preview c${profile.color}">${avatar(profile)}</div>
      <div class="options">
        ${choices('figure', 'Figur', FIGURE_NAMES)}
        ${choices('mood', 'Ausdruck', MOOD_NAMES)}
        ${choices('extra', 'Zubehör', EXTRA_NAMES)}
        ${choices('color', 'Farbe', COLOR_NAMES)}
      </div>
    </section>
    <section class="entry">
      <h1>${logo}<span>Streamer Games</span></h1>
      <form data-form="create">
        <label for="name">Dein Name</label>
        <input id="name" name="name" value="${profile.name}" maxlength="${NAME_MAX}" autocomplete="off" spellcheck="false" ${error?.at === 'name' && html`aria-invalid="true" aria-describedby="error-name"`} />
        ${errorText('name')}
        <button class="primary" ${locked && html`disabled`}>Lobby eröffnen</button>
      </form>
      <form data-form="join">
        <label for="code">Oder Code vom Host eingeben</label>
        <div class="row">
          <input id="code" name="code" class="code" value="${store.code ?? ''}" maxlength="${CODE_LENGTH}" autocomplete="off" spellcheck="false" ${error?.at === 'code' && html`aria-invalid="true" aria-describedby="error-code"`} />
          <button class="secondary" ${locked && html`disabled`}>Beitreten</button>
        </div>
        ${errorText('code')}
      </form>
      <div class="status" role="status">
        ${errorText('home')}
        ${busy ? html`<span>Verbinde …</span><button class="quiet" data-do="cancel">Abbrechen</button>` : updateButton()}
      </div>
      ${reportButton()}
    </section>
    ${!busy && updatePopup()}
  </main>`
}

const setupOf = (v: LobbyView) => v.game as Setup
const stageOf = (v: LobbyView | null) => (!v?.game ? 'lobby' : setupOf(v).phase === 'setup' ? 'setup' : 'game')
const listOpen = () => !!root.querySelector('.roster:popover-open')
const lastScreen = () => trail.findLastIndex((s) => s !== browsing)
const lastChoice = (v: LobbyView) => picked.findLastIndex((c) => c.fits(setupOf(v), v.players.filter((p) => p.connected).length))

/** What the back button would do now. */
function nextBack(v: LobbyView) {
  if (listOpen()) return 'list'
  if (adjusting) return 'adjust'
  if (!v.game) return lastScreen() < 0 ? 'leave' : 'screen'
  if (stageOf(v) === 'game') return null
  if (lastChoice(v) >= 0) return 'choice'
  return v.hostId === you || (v.directorId === you && !gameOf(v)?.undirected) ? 'stop' : null
}

function back(v: LobbyView) {
  const step = nextBack(v)
  if ((step === 'stop' || step === 'leave') && backAsked !== step) {
    backAsked = step
    clearTimeout(backTimer)
    backTimer = window.setTimeout(() => {
      backAsked = null
      draw()
    }, 4_000)
    return draw()
  }
  backAsked = null
  switch (step) {
    // The button itself closes the list, see backButton().
    case 'list': return
    case 'adjust':
      adjusting = false
      break
    case 'screen': {
      const at = lastScreen()
      browsing = trail[at]!
      trail.length = at
      break
    }
    case 'choice': {
      // The last step is still on its way to the host, so what is on screen is old.
      if (arrived < undoneAt && performance.now() - undoneAt < 1_000) return
      undoneAt = performance.now()
      const at = lastChoice(v)
      const { undo } = picked[at]!
      picked.length = at
      for (const send of undo) act(send)
      break
    }
    case 'stop': return session?.send({ t: 'stop' })
    case 'leave': return session?.leave()
  }
  draw()
}

function forget() {
  trail = []
  picked = []
  backAsked = null
}

function browse(to: Shelf) {
  if (to !== browsing) trail.push(browsing)
  browsing = to
}

const goBack = (v: LobbyView) => {
  const step = nextBack(v)
  const asking = step !== backAsked ? null : step === 'stop' ? 'Alle zur Lobby?' : step === 'leave' ? (v.hostId === you ? 'Lobby beenden?' : 'Verlassen?') : null
  return backButton(!!step, asking, step === 'list')
}

const table = (v: LobbyView): Table => ({ you, players: v.players, back: goBack(v), live: (p) => !!cams.streamOf(p, you), tools: tools(v), isHost: v.hostId === you, adjusting, search, group, color, voice: store.voice !== 'off', age: performance.now() - arrived })

const tools = (v: LobbyView) => html`<div class="tools">
  <button class="quiet" data-do="cam" aria-pressed="${!!cams.own}" ${camBusy && html`disabled`}>${cams.own ? icons.cam : icons.camOff}<span>${cams.own ? 'Kamera an' : 'Kamera aus'}</span></button>
  ${v.hostId === you && roster(v.players, you, kickAsked)}
  <button class="quiet" data-do="leave">${icons.leave}<span>${v.hostId !== you ? 'Verlassen' : leaveAsked ? 'Wirklich für alle?' : 'Lobby beenden'}</span></button>
</div>`

function tile(p: PlayerView, v: LobbyView) {
  const undirected = gameOf(v)?.undirected
  const isDirector = p.id === v.directorId && !undirected
  const role = [p.id === you && 'Du', p.id === v.hostId && 'Host'].filter(Boolean).join(', ')
  return html`<li class="tile c${p.color} ${isDirector && 'is-director'} ${!p.connected && 'is-away'}" data-key="${p.id}">
    ${face(p, table(v))}
    <div class="nameplate">
      ${nameTag(p.name)}
      ${role && html`<small>${role}</small>`}
    </div>
    ${isDirector
      ? html`<span class="badge">${icons.director}Spielleitung</span>`
      : v.hostId === you && p.connected && !undirected && html`<button class="pick" data-do="director" data-id="${p.id}" aria-label="${p.name} zur Spielleitung machen">${icons.director}<span>Leitung geben</span></button>`}
  </li>`
}

function startPanel(v: LobbyView) {
  const game = gameOf(v)
  const missing = (game?.min ?? MIN_PLAYERS) - v.players.filter((p) => p.connected).length
  const hint =
    missing > 0
      ? `Es ${missing === 1 ? 'fehlt noch 1 Person' : `fehlen noch ${missing} Personen`}.`
      : !game
        ? null
        : !game.undirected && !v.players.some((p) => p.id === v.directorId && p.connected)
          ? v.hostId === you ? 'Wähle über die Lampe, wer das Spiel leitet.' : 'Der Host vergibt die Spielleitung.'
          : v.hostId !== you ? 'Der Host startet gleich.' : null
  return html`<div class="start">
    ${hint ? html`<p class="hint" role="status">${hint}</p>` : game && html`<button class="primary" data-do="start">Spiel starten</button>`}
    ${v.hostId === you && v.resettable > 0 && html`<button class="quiet" data-do="reset">${icons.restart}<span>${v.resettable} gespielte Fragen zurücksetzen</span></button>`}
  </div>`
}

const roomHeader = (v: LobbyView) => html`<header>
  <div class="lead">${goBack(v)}<div class="wordmark">${logo}<span>Streamer Games</span></div></div>
  <div class="room">
    <span id="code-label">Code</span>
    <output class="code" aria-labelledby="code-label">${v.code}</output>
    <button class="quiet" data-do="copy-code">${copied === 'code' ? icons.check : icons.copy}<span>${copied === 'code' ? 'Kopiert' : 'Kopieren'}</span></button>
  </div>
  ${tools(v)}
</header>`

const libraryScreen = (v: LobbyView) => html`<main class="library" data-key="${browsing}">
  ${roomHeader(v)}
  ${errorText('cam')}
  ${library(games, v.players)}
</main>`

function lobbyScreen(v: LobbyView) {
  const game = gameOf(v)
  return html`<main class="lobby" data-key="lobby">
    ${roomHeader(v)}
    ${reconnecting && html`<div class="banner" role="alert">Verbindung zum Host verloren. Neuer Versuch läuft …</div>`}
    <aside class="chosen" aria-label="Spiel">
      ${game
        ? html`<img class="cover" data-key="${game.id}" src="${game.cover}" alt="${game.title}" /><p class="about">${game.tagline}</p>`
        : html`<div class="card cover nocover" data-key="none">${logo}<p>Der Host sucht ein Spiel aus.</p></div>`}
      ${v.hostId === you && html`<button class="secondary" data-do="browse">${icons.swap}<span>Spiel wechseln</span></button>`}
      ${startPanel(v)}
    </aside>
    <section class="people" aria-label="In der Lobby">
      <div class="line"><h2>In der Lobby <small>${v.players.length} von ${MAX_PLAYERS}</small></h2>${reportButton()}</div>
      ${errorText('cam')}
      ${seats('tiles', 'In der Lobby', v.players.map((p) => tile(p, v)))}
    </section>
  </main>`
}

const endedScreen = () => html`<main class="ended" data-key="ended">
  <section class="card">
    ${logo}
    <h1>${endedText}</h1>
    <button class="primary" data-do="home">Zur Startseite</button>
    ${reportButton()}
  </section>
</main>`

/** The running game, covered by a notice while the director or the host is missing. */
function gameScreen(v: LobbyView) {
  const others = v.players.filter((p) => p.connected)
  return html`${gameOf(v)?.screen(v.game, table(v))}
    ${reconnecting
      ? html`<div class="moment" role="alert" data-key="notice"><div class="card notice"><h2>Verbindung zum Host verloren</h2><p>Neuer Versuch läuft. Dein Platz bleibt frei.</p></div></div>`
      : v.paused && html`<div class="moment" role="alert" data-key="notice"><div class="card notice">
          <h2>Pause: Die Spielleitung ist weg</h2>
          ${v.hostId === you
            ? html`<p>Warte kurz oder gib jemand anderem die Leitung. Wer leitet, spielt nicht mehr mit.</p>
              <div class="choices">${others.map((p) => html`<button class="secondary" data-do="director" data-id="${p.id}">${p.name}</button>`)}</div>
              <button class="quiet" data-do="stop">Spiel abbrechen</button>`
            : html`<p>Der Host kann jemand anderem die Leitung geben.</p>`}
        </div></div>`}`
}

const gameOf = (v: LobbyView | null) => games.find((g) => g.id === v?.gameId)

const clock = () => {
  const timer = (view?.game as { timer?: Timer | null } | null)?.timer
  return timer?.running ? secondsLeft(timer, performance.now() - arrived) : null
}
// Clocks count down here, the host only reports changes.
let lastSeconds: number | null = null
setInterval(() => {
  const seconds = clock()
  if (seconds !== null && seconds !== lastSeconds) draw()
  // Without a director the narrator goes on at zero, and a beep at night would give away who is awake.
  if (seconds === 0 && lastSeconds && !gameOf(view)?.undirected) play('time')
  lastSeconds = seconds
}, 200)

function draw() {
  render(root, screen === 'lobby' && view ? (view.game ? gameScreen(view) : browsing ? libraryScreen(view) : lobbyScreen(view)) : screen === 'ended' ? endedScreen() : homeScreen())
  for (const video of root.querySelectorAll('video')) {
    const player = view?.players.find((p) => p.id === video.dataset.player)
    const stream = player ? cams.streamOf(player, you) : null
    video.muted = true
    if (video.srcObject !== stream) video.srcObject = stream
    if (stream && video.paused) void video.play().catch(() => {})
  }
  for (const value of root.querySelectorAll<HTMLElement>('[data-count]')) countUp(value)
  paint(root, draw)
  const now = root.querySelector<HTMLFormElement>('form[data-say]')
  if (now !== form) now?.querySelector<HTMLInputElement>('input:enabled')?.focus()
  form = now
}

const events: Events = {
  onPeer: (peer) => cams.attach(peer),
  onState(next, id) {
    const back = screen !== 'lobby' || reconnecting
    screen = 'lobby'
    reconnecting = false
    const sound = view?.game && next.game ? gameOf(next)?.sound?.(view.game, next.game, id) : null
    if (sound) play(sound)
    const line = next.game ? gameOf(next)?.line?.(next.game) : null
    if (!line) hush()
    else if (line.n !== heard) {
      heard = line.n
      // After a rejoin the line is old, or half over.
      if (line.age < 1_500 && store.voice !== 'off') void speak(line.url)
    }
    // The director keeps the correction buttons open, a player's choice ends with the question.
    const asked = (v: LobbyView | null) => (v?.game as { question?: { text: string } | null } | null)?.question?.text
    if (!next.game || next.directorId !== view?.directorId || (next.directorId !== id && asked(next) !== asked(view))) adjusting = false
    if (!next.game) search = group = ''
    const mixing = (v: LobbyView | null) => (v?.game as PunktewandView | null)?.color
    const mix = mixing(next)
    // The host names the pictures anew in every round.
    if (mix?.pictures.grey !== mixing(view)?.pictures.grey) color = GREY
    // After a restart the last colour comes back from the host.
    if (!color.touched && mix?.mine?.value != null) color = { ...toHsv(mix.mine.value), touched: true }
    const missed = back || view?.paused
    if (stageOf(next) !== stageOf(view)) forget()
    view = next
    arrived = performance.now()
    you = id
    store.code = next.code
    // A fresh seat link starts with the camera marked off.
    if (back && cams.own) session?.send({ t: 'cam', on: true })
    cams.update(next.players, you)
    draw()
    // What was typed while the connection was gone.
    if (back) queueDraft()
    if (missed) queueColor()
  },
  onLost() {
    reconnecting = true
    draw()
  },
  onEnd(message) {
    const wasIn = screen === 'lobby'
    cams.reset()
    hush()
    heard = 0
    session = null
    view = null
    reconnecting = false
    adjusting = false
    leaveAsked = 0
    forget()
    error = null
    if (wasIn && message) {
      screen = 'ended'
      endedText = message
    } else {
      screen = 'home'
      if (message) error = { at: 'home', text: message }
    }
    draw()
  },
}

async function toggleCam() {
  error = null
  if (cams.own) {
    cams.stop()
    session?.send({ t: 'cam', on: false })
    return draw()
  }
  camBusy = true
  draw()
  try {
    const stream = await cams.start()
    if (screen !== 'lobby') cams.stop()
    else {
      stream.getVideoTracks()[0]!.onended = () => {
        cams.stop()
        session?.send({ t: 'cam', on: false })
        error = { at: 'cam', text: 'Die Kamera wurde getrennt.' }
        draw()
      }
      session?.send({ t: 'cam', on: true })
      if (view) cams.update(view.players, you)
    }
  } catch (e) {
    const name = e instanceof Error ? e.name : String(e)
    log(`camera ${name}`)
    error = {
      at: 'cam',
      text:
        name === 'NotFoundError'
          ? 'Keine Kamera gefunden. Du spielst mit deinem Avatar.'
          : name === 'NotAllowedError'
            ? 'Windows blockiert die Kamera. Erlaube sie unter Einstellungen, Datenschutz, Kamera.'
            : 'Die Kamera ist nicht bereit. Vielleicht nutzt sie gerade ein anderes Programm.',
    }
  }
  camBusy = false
  draw()
}

/** The main process does the work, see update.ts. */
async function syncUpdate(method = 'GET') {
  update = await (await fetch('/update', { method })).json()
  draw()
  if (update.percent !== null) setTimeout(syncUpdate, 300)
}

async function copy(what: 'code' | 'report') {
  await navigator.clipboard.writeText(what === 'code' ? view!.code : report())
  copied = what
  draw()
  clearTimeout(copiedTimer)
  copiedTimer = window.setTimeout(() => {
    copied = null
    draw()
  }, 2_000)
}

/** Sends a game button's action with its data-* values. The host checks everything. */
function act({ act: a, id, category, value, delta }: Send, text?: string[]) {
  session?.send({ t: 'act', action: { a, id, category: Number(category), value: Number(value), delta: Number(delta), text } })
}

const typed = (f: HTMLFormElement) => [...f.querySelectorAll('input')].map((i) => i.value)

/** Fields that are saved while someone types, at most every 300 ms. */
function queueDraft() {
  if (!form?.dataset.draft || draftTimer) return
  const mine = form
  draftTimer = window.setTimeout(() => {
    draftTimer = 0
    // A form of the next round is another one.
    if (mine === form) act({ act: mine.dataset.draft }, typed(mine))
    else queueDraft()
  }, 300)
}

/** The mixed colour goes to the host at most every 100 ms, so it counts even if the time runs out. */
function queueColor() {
  if (colorTimer || !color.touched) return
  colorTimer = window.setTimeout(() => {
    colorTimer = 0
    if (color.touched) act({ act: 'color', value: String(fromHsv(color.h, color.s, color.v)) })
  }, 100)
}

function mix(change: Partial<typeof color>) {
  const inside = (n: number) => Math.max(0, Math.min(1, n))
  const next = { ...color, ...change }
  color = { h: inside(next.h), s: inside(next.s), v: inside(next.v), touched: true }
  queueColor()
  draw()
}

const mixAt = (e: PointerEvent, knob: HTMLElement) => {
  const box = knob.getBoundingClientRect()
  const x = (e.clientX - box.left) / box.width
  mix(knob.dataset.mix === 'hue' ? { h: x } : { s: x, v: 1 - (e.clientY - box.top) / box.height })
}

root.addEventListener('pointerdown', (event) => {
  const e = event as PointerEvent
  const knob = (e.target as Element).closest<HTMLElement>('[data-mix]')
  if (!knob || e.button !== 0) return
  knob.setPointerCapture(e.pointerId)
  mixAt(e, knob)
})
root.addEventListener('pointermove', (event) => {
  const e = event as PointerEvent
  const knob = (e.target as Element).closest<HTMLElement>('[data-mix]')
  if (knob?.hasPointerCapture(e.pointerId)) mixAt(e, knob)
})
root.addEventListener('keydown', (event) => {
  const e = event as KeyboardEvent
  const kind = (e.target as HTMLElement).dataset.mix
  const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [0, 0]
  if (!kind || (!x && !y)) return
  e.preventDefault()
  const step = (e.shiftKey ? 0.1 : 0.01) * (kind === 'hue' ? 0.5 : 1)
  mix(kind === 'hue' ? { h: color.h + (x! + y!) * step } : { s: color.s + x! * step, v: color.v + y! * step })
})

// Buzzing counts from the press, not from the release.
root.addEventListener('pointerdown', (event) => {
  const e = event as PointerEvent
  const button = (e.target as Element).closest<HTMLButtonElement>('[data-act=buzz]')
  if (button && !button.disabled && e.button === 0) act(button.dataset)
})

// Opening or closing the list of people changes what the back button does.
root.addEventListener('toggle', (e) => (e.target as Element).id === 'roster' && draw(), true)

// In a form with many fields Enter goes to the next one, and from the last one to the button.
root.addEventListener('keydown', (event) => {
  const e = event as KeyboardEvent
  const input = e.target as HTMLInputElement
  if (e.key !== 'Enter' || input.tagName !== 'INPUT' || !input.form?.dataset.draft) return
  e.preventDefault()
  const fields = [...input.form.querySelectorAll<HTMLElement>('input, button')]
  fields[fields.indexOf(input) + 1]?.focus()
})

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || view?.gameId !== 'punktewand' || !view.game) return
  // Without a buzzer the space bar presses buttons as usual.
  if (view.directorId === you || ['setup', 'color'].includes((view.game as PunktewandView).phase)) return
  // Keeps the space bar from pressing whatever button has the focus.
  e.preventDefault()
  if (!e.repeat && canBuzz(view.game as PunktewandView, you)) act({ act: 'buzz' })
})

root.addEventListener('click', (event) => {
  const e = event as MouseEvent
  const button = (e.target as Element).closest<HTMLElement>('[data-do], [data-act]')
  if (!button) return
  // A mouse buzz was already sent on press. A click without a mouse has detail 0.
  if (button.dataset.act) {
    if (button.dataset.act === 'buzz' && e.detail > 0) return
    const choice = view?.game && !view.paused ? choiceOf(setupOf(view), { ...button.dataset }, you) : null
    if (choice) picked.push(choice)
    return act(button.dataset)
  }
  const id = button.dataset.id ?? ''
  switch (button.dataset.do) {
    case 'cam': return void toggleCam()
    case 'copy-code': return void copy('code')
    case 'report': return void copy('report')
    case 'director': return session?.send({ t: 'director', id })
    case 'back': return view ? back(view) : undefined
    case 'browse':
      browse('games')
      return draw()
    case 'game':
      browse(null)
      return session?.send({ t: 'game', id })
    case 'group':
      group = id
      search = ''
      return draw()
    case 'start': return session?.send({ t: 'start' })
    case 'stop': return session?.send({ t: 'stop' })
    case 'reset': return session?.send({ t: 'reset' })
    case 'adjust':
      adjusting = !adjusting
      return draw()
    case 'voice':
      store.voice = store.voice === 'off' ? 'on' : 'off'
      if (store.voice === 'off') hush()
      return draw()
    case 'cancel': return session?.leave()
    case 'leave':
      if (view?.hostId !== you || leaveAsked) return session?.leave()
      // One wrong click must not end the evening for everyone.
      leaveAsked = window.setTimeout(() => {
        leaveAsked = 0
        draw()
      }, 4_000)
      return draw()
    case 'kick':
      clearTimeout(kickTimer)
      if (kickAsked === id) {
        kickAsked = null
        return session?.send({ t: 'kick', id })
      }
      kickAsked = id
      kickTimer = window.setTimeout(() => {
        kickAsked = null
        draw()
      }, 4_000)
      return draw()
    case 'update': return void syncUpdate('POST')
    case 'home':
      screen = 'home'
      return draw()
  }
})

root.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement
  if (input.name === 'name') store.name = profile.name = input.value
  if (input.name in LOOK) {
    const part = input.name as keyof Look
    store[part] = String((profile[part] = Number(input.value)))
    draw()
  }
  if (input.name === 'search') {
    search = input.value
    draw()
  }
  if (input.form?.dataset.draft) queueDraft()
  if (input.name === 'code') input.value = store.code = cleanCode(input.value)
})

root.addEventListener('submit', (e) => {
  e.preventDefault()
  const target = e.target as HTMLFormElement
  if (session) return target.dataset.say ? act({ act: target.dataset.say }, typed(target)) : undefined
  const code = cleanCode(root.querySelector<HTMLInputElement>('#code')!.value)
  const joining = target.dataset.form === 'join'
  const fail = (at: 'name' | 'code', text: string) => {
    error = { at, text }
    draw()
    root.querySelector<HTMLInputElement>(`#${at}`)!.focus()
  }
  if (!profile.name.trim()) return fail('name', 'Gib zuerst deinen Namen ein.')
  if (joining && code.length !== CODE_LENGTH) return fail('code', `Der Code hat ${CODE_LENGTH} Zeichen.`)
  error = null
  screen = 'connecting'
  browsing = joining ? null : 'games'
  if (!joining) {
    void loadOwn()
    void loadTasks()
  }
  session = joining ? joinLobby(code, { ...profile }, events) : openLobby({ ...profile }, events)
  draw()
})

// Closing the host's window must still tell everyone that the lobby is over.
window.addEventListener('beforeunload', (e) => {
  if (!session || !view || view.hostId !== you) return
  e.preventDefault()
  session.leave()
  setTimeout(() => window.close(), 400)
})

draw()
void syncUpdate().then(() => root.querySelector<HTMLElement>('#update')?.showPopover())
