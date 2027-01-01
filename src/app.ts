import '@fontsource-variable/big-shoulders/wght.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import './style.css'
import './ui/game.css'
import './games/werwoelfe/screen.css'
import './games/hoehertiefer/screen.css'
import './games/gleichewelle/screen.css'
import './games/stadtlandfluss/screen.css'
import './games/steilkurve/screen.css'
import './games/eingeschult/screen.css'
import { GRID } from './games/eingeschult/ink.ts'
import { Pad, paintSheets } from './games/eingeschult/pad.ts'
import type { EingeschultView } from './games/eingeschult/rules.ts'
import { mayDraw } from './games/eingeschult/screen.ts'
import { fromHsv, toHsv } from './games/punktewand/color.ts'
import { loadOwn, loadTasks } from './games/punktewand/own.ts'
import { paint } from './games/punktewand/paint.ts'
import type { PunktewandView } from './games/punktewand/rules.ts'
import { canBuzz } from './games/punktewand/screen.ts'
import type { Game, Timer } from './games/game.ts'
import { games } from './games/registry.ts'
import { Cams, openCamera } from './net/cams.ts'
import { FriendList, makeSecret, readIdentity } from './net/friendlist.ts'
import { connectFriends } from './net/friends.ts'
import { log, report } from './net/log.ts'
import { cleanCode, CODE_LENGTH, isLook, LOOK, MAX_PLAYERS, MIN_PLAYERS } from './net/protocol.ts'
import type { LobbyView, Look, PlayerView, Profile } from './net/protocol.ts'
import { joinLobby, openLobby } from './net/session.ts'
import type { Events, Session } from './net/session.ts'
import { countUp } from './ui/count.ts'
import { choiceOf } from './ui/choices.ts'
import type { Choice, Send, Setup } from './ui/choices.ts'
import { html, render } from './ui/dom.ts'
import { homeScreen } from './ui/home.ts'
import { icons, logo } from './ui/icons.ts'
import { backdrop, library } from './ui/library.ts'
import { forceLessMotion } from './ui/motion.ts'
import { friendsButton, friendsPanel, inviteNotice, settingsButton, settingsPanel, showTag } from './ui/panels.ts'
import type { Friend, Friends } from './ui/panels.ts'
import { applyLevels, hush, levels, play, speak } from './ui/sounds.ts'
import { backButton, face, nameTag, roster, seats, secondsLeft } from './ui/table.ts'
import type { Table } from './ui/table.ts'
import type { Update } from './update.ts'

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

for (const key of ['all', 'effects', 'voice'] as const) {
  const n = Number(store[`level-${key}`] ?? 100)
  levels[key] = n >= 0 && n <= 100 ? n : 100
}
levels.muted = store.muted === 'on'
forceLessMotion(store.lessMotion === 'on')

/** The friends, once this window has them. Only one window per PC does. */
let circle: FriendList | null = null
let elsewhere = false
let cutFriends: (() => void) | null = null
/** What the friends panel shows besides the friends. */
const panel = { tagShown: false, editing: false, removing: null as string | null, error: null as string | null, joining: null as string | null }
let removeTimer = 0
/** The first click on "Neuer Tag". */
let newTagAsked = 0
let invitesBefore = 0
const isHidden = () => store.friends === 'off'

let screen: 'home' | 'connecting' | 'lobby' | 'ended' = 'home'
let session: Session | null = null
let view: LobbyView | null = null
let you = ''
let reconnecting = false
let endedText = ''
let error: { at: 'name' | 'code' | 'home' | 'cam'; text: string } | null = null
let camBusy = false
let copied: 'code' | 'report' | 'tag' | null = null
let copiedTimer = 0
let adjusting = false
/** The narrator's last line, so none is played twice. */
let heard = 0
/** What the host is looking through. Everyone else is always in the lobby room. */
type Shelf = 'games' | null
let browsing: Shelf = null
/** The game the host looks at in the library, the one before it below. Every look has its own key, so it fades in. */
let looks: { key: string; game: Game }[] = []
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
const pad = new Pad((id, steps) => act({ act: 'draw', id }, steps))
/** The form that got the focus when it appeared. */
let form: HTMLFormElement | null = null
let draftTimer = 0
/** Whom the host is about to remove. */
let kickAsked: string | null = null
let kickTimer = 0
let arrived = 0
/** The camera picture in the settings, and the cameras to choose from. */
let preview: MediaStream | null = null
let previewError: string | null = null
let cameras: { id: string; name: string }[] = []
// Electron never reports display-mode: fullscreen. Only then does the page reach the full height of the screen.
const isFullscreen = () => innerHeight === window.screen.height
addEventListener('resize', () => draw())
let update: Update = { version: '', percent: null, failed: false }

const cams = new Cams(() => draw())

const errorText = (at: string) =>
  error?.at === at && html`<p class="error" id="error-${at}" role="alert">${error.text}</p>`

const reportButton = () =>
  html`<button class="quiet" data-do="report">${copied === 'report' ? icons.check : icons.copy}<span>${copied === 'report' ? 'Diagnose kopiert' : 'Diagnose kopieren'}</span></button>`

const setupOf = (v: LobbyView) => v.game as Setup
const stageOf = (v: LobbyView | null) => (!v?.game ? 'lobby' : setupOf(v).phase === 'setup' ? 'setup' : 'game')
/** The id of the open list or panel. */
const listOpen = () => root.querySelector(':is(.roster, .drawer):popover-open')?.id ?? null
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
  return backButton(!!step, asking, listOpen())
}

const table = (v: LobbyView): Table => ({ you, players: v.players, back: goBack(v), live: (p) => !!cams.streamOf(p, you), tools: tools(v), isHost: v.hostId === you, adjusting, search, group, color, pen: pad.pen, voice: store.voice !== 'off', age: performance.now() - arrived })

const tools = (v: LobbyView) => html`<div class="tools">
  <button class="quiet" data-do="cam" aria-pressed="${!!cams.own}" ${camBusy && html`disabled`}>${cams.own ? icons.cam : icons.camOff}<span>${cams.own ? 'Kamera an' : 'Kamera aus'}</span></button>
  ${v.hostId === you && roster(v.players, you, kickAsked)}
  ${v.game && friendsButton(friendsNow(), false)}
  ${settingsButton(false)}
  <button class="quiet" data-do="leave">${icons.leave}<span>${v.hostId !== you ? 'Verlassen' : leaveAsked ? 'Wirklich für alle?' : 'Lobby beenden'}</span></button>
</div>`

function tile(p: PlayerView, v: LobbyView) {
  const undirected = gameOf(v)?.undirected
  const isDirector = p.id === v.directorId && !undirected
  const role = [p.id === you && 'Du', p.id === v.hostId && 'Host'].filter(Boolean).join(', ')
  return html`<li class="tile c${p.color} ${isDirector && 'is-director'} ${!p.connected && 'is-away'}" data-key="${p.id}">
    ${face(p, table(v))}
    ${addButton(p)}
    <div class="nameplate">
      ${nameTag(p.name)}
      ${role && html`<small>${role}</small>`}
    </div>
    ${isDirector
      ? html`<span class="badge">${icons.director}Spielleitung</span>`
      : v.hostId === you && p.connected && !undirected && html`<button class="pick" data-do="director" data-id="${p.id}" aria-label="${p.name} zur Spielleitung machen">${icons.director}<span>Leitung geben</span></button>`}
  </li>`
}

/** On everybody who is no friend yet. People on 2.0.0 have no tag. */
function addButton(p: PlayerView) {
  if (!p.tag || p.id === you || !circle || isHidden() || circle.friends.some((f) => f.tag === p.tag)) return null
  const asked = circle.waiting.includes(p.tag)
  const label = asked ? `${p.name} ist angefragt` : circle.requests.some((r) => r.tag === p.tag) ? `Freundschaft mit ${p.name} annehmen` : `${p.name} als Freund hinzufügen`
  return html`<button class="pick add" data-do="add-friend" data-id="${p.tag}" aria-label="${label}" title="${label}" ${asked && html`disabled`}>${asked ? icons.check : icons.friends}</button>`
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

const lookAt = (game: Game) => {
  if (looks.at(-1)?.game !== game) looks = [...looks.slice(-1), { key: `${game.id}-${performance.now()}`, game }]
}

const libraryScreen = (v: LobbyView) => {
  if (!looks.length) lookAt(gameOf(v) ?? games[0]!)
  return html`<main class="library" data-key="${browsing}">
  ${backdrop(looks)}
  ${roomHeader(v)}
  ${errorText('cam')}
  ${library(games, v.players, looks.at(-1)!.game.id)}
</main>`
}

function lobbyScreen(v: LobbyView) {
  const game = gameOf(v)
  return html`<main class="lobby" data-key="lobby">
    ${game && backdrop([{ key: game.id, game }])}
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
  // The last strokes, before the host stops taking them.
  if (seconds === 0) pad.flush()
  lastSeconds = seconds
}, 200)

const settings = () => settingsPanel({
  levels, silent: store.voice === 'off', fullscreen: isFullscreen(), lessMotion: store.lessMotion === 'on',
  cameras, camera: store.camera ?? '', preview: !!preview, cameraError: previewError, hidden: isHidden(), newTag: circle && !!newTagAsked, version: __APP_VERSION__, report: reportButton(),
})

const screenNow = () => screen === 'lobby' && view ? (view.game ? gameScreen(view) : browsing ? libraryScreen(view) : lobbyScreen(view)) : screen === 'ended' ? endedScreen() : homeScreen({ profile, code: store.code ?? '', busy: screen === 'connecting', wrong: error?.at ?? null, errorText, update, report: reportButton() })

function friendsNow(): Friends {
  const list = (circle?.friends ?? []).map((f): Friend => {
    const now = circle!.statusOf(f.tag)
    const here = view?.players.some((p) => p.tag === f.tag && p.connected)
    return {
      ...f, count: now?.count, invited: circle!.invited.has(f.tag), game: games.find((g) => g.id === now?.game)?.title ?? 'neues Spiel',
      state: !now ? 'offline' : here ? 'here' : codeOf(f.tag) && now.code ? 'open' : now.state,
    }
  })
  return {
    tag: circle?.me.tag ?? '', tagCopied: copied === 'tag', ...panel, list, elsewhere, hidden: isHidden(),
    requests: (circle?.requests ?? []).map((r) => ({ ...r, state: 'online' })), waiting: [...(circle?.waiting ?? [])],
    invites: [...(circle?.invites.keys() ?? [])].filter((tag) => codeOf(tag) && list.some((f) => f.tag === tag && f.state !== 'here')),
    canInvite: !!view && !view.game, open: view?.hostId === you && !view.game ? store.lobbyOpen !== 'off' : null,
    joining: panel.joining === null || !codeOf(panel.joining) ? null : { tag: panel.joining, text: view?.hostId === you ? 'Deine Lobby endet dann für alle.' : 'Du verlässt dann deine Lobby.' },
  }
}

let tellTimer = 0
/** Not on every key while the name is typed: friends cut off whoever sends too much. */
const tellSoon = () => {
  tellTimer ||= window.setTimeout(tellFriends, 400)
}

/** Tells the friends what this player is doing. The code is only for the host's friends, and only while there is room. */
function tellFriends() {
  tellTimer = 0
  const room = view && view.hostId === you && !view.game && store.lobbyOpen !== 'off' && view.players.filter((p) => p.connected).length < MAX_PLAYERS
  const { token: _, tag: _tag, ...look } = profile
  circle?.setSelf({
    ...look, name: profile.name.replace(/\s+/g, ' ').trim() || 'Spieler', state: view?.game ? 'game' : view ? 'lobby' : 'online',
    ...(view && { count: view.players.length, game: view.game ? view.gameId ?? undefined : undefined }), ...(room && { code: view!.code }),
  })
}

/** The newest invitation, outside a running game. */
const notice = (v: Friends) => {
  const friend = !view?.game && screen !== 'connecting' && v.list.find((f) => f.tag === v.invites.at(-1))
  return friend && inviteNotice(friend, v.joining)
}

function draw() {
  tellSoon()
  const friends = friendsNow()
  render(root, html`${screenNow()}${!view?.game && friendsButton(friends, true)}${notice(friends)}${friendsPanel(friends)}${settings()}`)
  for (const video of root.querySelectorAll('video')) {
    const player = view?.players.find((p) => p.id === video.dataset.player)
    const stream = video.id === 'preview' ? preview : player ? cams.streamOf(player, you) : null
    video.muted = true
    if (video.srcObject !== stream) video.srcObject = stream
    if (stream && video.paused) void video.play().catch(() => {})
  }
  // Once clicked, a switch no longer follows its attribute.
  for (const box of root.querySelectorAll<HTMLInputElement>('.switch input')) box.checked = box.hasAttribute('checked')
  for (const value of root.querySelectorAll<HTMLElement>('[data-count]')) countUp(value)
  paint(root, draw)
  const own = root.querySelector<HTMLCanvasElement>('[data-pad]')
  if (own) pad.paint(own)
  paintSheets(root)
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
    const school = next.gameId === 'eingeschult' ? next.game as EingeschultView | null : null
    pad.open(school?.mine ?? null, back)
    if (school?.closed) {
      pad.up()
      pad.flush()
    }
    if (school && next.directorId !== id && !school.mine) adjusting = false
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
    const stream = await cams.start(store.camera)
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
    error = { at: 'cam', text: cameraText(name) }
  }
  camBusy = false
  draw()
}

const cameraText = (name: string) =>
  name === 'NotFoundError'
    ? 'Keine Kamera gefunden. Du spielst mit deinem Avatar.'
    : name === 'NotAllowedError'
      ? 'Windows blockiert die Kamera. Erlaube sie unter Einstellungen, Datenschutz, Kamera.'
      : 'Die Kamera ist nicht bereit. Vielleicht nutzt sie gerade ein anderes Programm.'

const settingsOpen = () => !!root.querySelector('#settings:popover-open')

function stopPreview() {
  preview?.getTracks().forEach((t) => t.stop())
  preview = null
  previewError = null
}

async function startPreview() {
  stopPreview()
  const camera = store.camera
  try {
    const stream = await openCamera(camera)
    // Closed, or another camera chosen, while this one was starting.
    if (!settingsOpen() || camera !== store.camera || preview) return stream.getTracks().forEach((t) => t.stop())
    preview = stream
  } catch (e) {
    previewError = cameraText(e instanceof Error ? e.name : String(e))
  }
  draw()
}

async function listCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices()
  cameras = devices.filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== 'default').map((d, i) => ({ id: d.deviceId, name: d.label || `Kamera ${i + 1}` }))
  draw()
}

/** One short sound as loud as it would be now. Not at night in Werwölfe, where a sound gives away who is awake. */
function trySound(level: string) {
  if (view?.game && view.gameId === 'werwoelfe') return
  if (level === 'voice') void speak(new URL('./games/werwoelfe/voice/schuss-treffer.mp3', import.meta.url).href)
  else play('right')
}

/** The main process does the work, see update.ts. */
async function syncUpdate(method = 'GET') {
  update = await (await fetch('/update', { method })).json()
  draw()
  if (update.percent !== null) setTimeout(syncUpdate, 300)
}

async function copy(what: 'code' | 'report' | 'tag') {
  await navigator.clipboard.writeText(what === 'code' ? view!.code : what === 'tag' ? showTag(circle!.me.tag) : report())
  copied = what
  draw()
  clearTimeout(copiedTimer)
  copiedTimer = window.setTimeout(() => {
    copied = null
    draw()
  }, 2_000)
}

async function startFriends() {
  store.friendSecret ||= await makeSecret()
  circle = new FriendList(await readIdentity(store.friendSecret), store.friendList, (text) => (store.friendList = text), () => {
    const more = circle!.invites.size > invitesBefore
    invitesBefore = circle!.invites.size
    // In a running game only the badge: a sound at night in Werwölfe gives things away.
    if (more && !view?.game) play('joker')
    draw()
  })
  switchFriends()
}

/** Connects, or cuts everything while the player appears offline. */
function switchFriends() {
  if (isHidden() === !cutFriends) return draw()
  if (cutFriends) {
    cutFriends()
    cutFriends = null
  } else if (circle) cutFriends = connectFriends(circle)
  draw()
}

/** Forgets the old identity. Friends who are online hear of it. */
function renew() {
  for (const tag of [...circle!.friends.map((f) => f.tag), ...circle!.waiting]) circle!.remove(tag)
  // Leaves time for the goodbye messages.
  setTimeout(() => {
    cutFriends?.()
    cutFriends = circle = null
    delete store.friendSecret
    delete store.friendList
    void startFriends()
  }, 500)
}

/** The code of a friend's lobby, if this player may join it. Not while an update loads, because the app restarts after it. */
const codeOf = (tag: string) => (update.percent === null ? circle?.invites.get(tag) ?? circle?.statusOf(tag)?.code : undefined)

/** Joins a friend's lobby. Whoever is in another one is asked first. */
function joinFriend(tag: string) {
  const code = codeOf(tag)
  if (!code) return draw()
  if (view && panel.joining !== tag) {
    panel.joining = tag
    return draw()
  }
  panel.joining = null
  root.querySelector<HTMLElement>('#friends:popover-open')?.hidePopover()
  session?.leave()
  enter(code, 'Diese Lobby gibt es nicht mehr.')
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

/** The own canvas while this player may draw on it. */
const mayWrite = () => !!view?.game && view.gameId === 'eingeschult' && !view.paused && !reconnecting && mayDraw(view.game as EingeschultView, you)
const drawAt = (e: PointerEvent, canvas: HTMLElement, go: (x: number, y: number) => void) => {
  const box = canvas.getBoundingClientRect()
  go(((e.clientX - box.left) / box.width) * GRID[0], ((e.clientY - box.top) / box.height) * GRID[1])
}
root.addEventListener('pointerdown', (event) => {
  const e = event as PointerEvent
  const canvas = (e.target as Element).closest<HTMLElement>('[data-pad]')
  if (!canvas || e.button !== 0 || !e.isPrimary || !mayWrite()) return
  canvas.setPointerCapture(e.pointerId)
  drawAt(e, canvas, (x, y) => pad.down(x, y))
  draw()
})
root.addEventListener('pointermove', (event) => {
  const e = event as PointerEvent
  const canvas = (e.target as Element).closest<HTMLElement>('[data-pad]')
  if (!canvas?.hasPointerCapture(e.pointerId) || !mayWrite()) return
  // A fast pen moves more often than the screen is drawn.
  for (const part of e.getCoalescedEvents()) drawAt(part, canvas, (x, y) => pad.move(x, y))
})
for (const type of ['pointerup', 'pointercancel']) {
  root.addEventListener(type, (e) => {
    if (!(e.target as Element).closest('[data-pad]')) return
    pad.up()
    draw()
  })
}
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'z' || !e.ctrlKey || e.shiftKey || !mayWrite() || (e.target as Element).closest?.('.drawer')) return
  e.preventDefault()
  pad.undo()
  draw()
})

// Buzzing counts from the press, not from the release.
root.addEventListener('pointerdown', (event) => {
  const e = event as PointerEvent
  const button = (e.target as Element).closest<HTMLButtonElement>('[data-act=buzz]')
  if (button && !button.disabled && e.button === 0) act(button.dataset)
})

// Opening or closing a list or panel changes what the back button does.
root.addEventListener('toggle', (e) => {
  const list = e.target as Element
  if (!list.matches('.roster, .drawer')) return
  if (list.id === 'settings') {
    if ((e as ToggleEvent).newState === 'open') void listCameras()
    else stopPreview()
  } else if (list.id === 'friends' && (e as ToggleEvent).newState === 'closed') {
    // The tag must not be on screen when the panel opens the next time, maybe on a stream.
    Object.assign(panel, { tagShown: false, editing: false, removing: null, error: null, joining: null })
  }
  draw()
}, true)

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
  if ((e.target as Element).closest?.('.drawer')) return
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
    // What is on the canvas counts before the next step does.
    pad.flush()
    if (['spy', 'done'].includes(button.dataset.act)) adjusting = false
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
    case 'ink':
      pad.take(Number(id))
      return draw()
    case 'wide':
      pad.widen(id === '1')
      return draw()
    case 'undo':
    case 'wipe':
      if (mayWrite()) pad[button.dataset.do === 'undo' ? 'undo' : 'clear']()
      return draw()
    case 'voice':
      store.voice = store.voice === 'off' ? 'on' : 'off'
      if (store.voice === 'off') hush()
      return draw()
    case 'preview':
      if (!preview) return void startPreview()
      stopPreview()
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
        const tag = view?.players.find((p) => p.id === id)?.tag
        if (tag) circle?.ban(tag)
        return session?.send({ t: 'kick', id })
      }
      kickAsked = id
      kickTimer = window.setTimeout(() => {
        kickAsked = null
        draw()
      }, 4_000)
      return draw()
    case 'add-friend': return void circle?.add(id)
    case 'request-yes': return circle?.accept(id)
    case 'request-no': return circle?.decline(id)
    case 'request-cancel': return circle?.remove(id)
    case 'invite': return view ? circle?.invite(id, view.code) : undefined
    case 'invite-no': return circle?.answerInvite(id, true)
    case 'join-friend': return joinFriend(id)
    case 'join-not':
      panel.joining = null
      return draw()
    case 'show-tag':
      panel.tagShown = !panel.tagShown
      return draw()
    case 'copy-tag': return void copy('tag')
    case 'edit-friends':
      panel.editing = !panel.editing
      panel.removing = null
      return draw()
    case 'unfriend':
      clearTimeout(removeTimer)
      if (panel.removing === id) {
        panel.removing = null
        return circle?.remove(id)
      }
      panel.removing = id
      removeTimer = window.setTimeout(() => {
        panel.removing = null
        draw()
      }, 4_000)
      return draw()
    case 'new-tag':
      clearTimeout(newTagAsked)
      if (newTagAsked) {
        newTagAsked = 0
        renew()
      } else {
        newTagAsked = window.setTimeout(() => {
          newTagAsked = 0
          draw()
        }, 4_000)
      }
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
  if (input.name.startsWith('level-')) {
    const level = input.name.slice(6) as 'all' | 'effects' | 'voice'
    store[input.name] = String((levels[level] = Number(input.value)))
    // Whoever moves a slider wants to hear something.
    levels.muted = false
    delete store.muted
    if (level === 'voice') delete store.voice
    applyLevels()
    draw()
  }
  if (input.name === 'search') {
    search = input.value
    draw()
  }
  if (input.form?.dataset.draft) queueDraft()
  if (input.name === 'friend-tag' && panel.error) {
    panel.error = null
    draw()
  }
  if (input.name === 'code') input.value = store.code = cleanCode(input.value)
})

root.addEventListener('change', (e) => {
  const { name, value, checked } = e.target as HTMLInputElement
  if (name.startsWith('level-')) return trySound(name.slice(6))
  switch (name) {
    case 'muted':
      levels.muted = checked
      store.muted = checked ? 'on' : 'off'
      applyLevels()
      break
    case 'fullscreen': return void fetch('/fullscreen', { method: 'POST' })
    case 'less-motion':
      store.lessMotion = checked ? 'on' : 'off'
      forceLessMotion(checked)
      break
    case 'camera':
      store.camera = value
      if (preview || previewError) void startPreview()
      // Twice: off, and on again with the other camera.
      if (cams.own) void toggleCam().then(toggleCam)
      break
    case 'hidden':
      store.friends = checked ? 'off' : 'on'
      return switchFriends()
    case 'open':
      store.lobbyOpen = checked ? 'on' : 'off'
      break
    default: return
  }
  draw()
})

for (const type of ['pointerover', 'focusin'])
  root.addEventListener(type, (e) => {
    const id = (e.target as Element).closest<HTMLElement>('.library button.cover')?.dataset.id
    const game = games.find((g) => g.id === id)
    if (!game || looks.at(-1)?.game === game) return
    lookAt(game)
    draw()
  })

root.addEventListener('submit', (e) => {
  e.preventDefault()
  const target = e.target as HTMLFormElement
  if (target.dataset.form === 'friend') {
    const input = target.querySelector('input')!
    panel.error = circle?.add(input.value) ?? null
    if (!panel.error) input.value = ''
    return draw()
  }
  if (session) return target.dataset.say ? act({ act: target.dataset.say }, typed(target)) : undefined
  const code = cleanCode(root.querySelector<HTMLInputElement>('#code')!.value)
  const joining = target.dataset.form === 'join'
  if (joining && profile.name.trim() && code.length !== CODE_LENGTH) return fail('code', `Der Code hat ${CODE_LENGTH} Zeichen.`)
  enter(joining ? code : null)
})

function fail(at: 'name' | 'code', text: string) {
  error = { at, text }
  draw()
  root.querySelector<HTMLInputElement>(`#${at}`)?.focus()
}

/** Joins the lobby with this code, or opens one. `nothing` is what to say when there is no such lobby. */
function enter(code: string | null, nothing?: string) {
  if (!profile.name.trim()) {
    screen = 'home'
    return fail('name', 'Gib zuerst deinen Namen ein.')
  }
  error = null
  // Otherwise it would come back after this lobby, even for someone the host removed.
  for (const [tag, c] of [...(circle?.invites ?? [])]) if (c === code) circle!.answerInvite(tag, false)
  screen = 'connecting'
  browsing = code ? null : 'games'
  if (!code) {
    void loadOwn()
    void loadTasks()
  }
  const me = { ...profile, tag: isHidden() ? undefined : circle?.me.tag }
  session = code ? joinLobby(code, me, events, nothing) : openLobby(me, events)
  draw()
}

// Closing the host's window must still tell everyone that the lobby is over.
window.addEventListener('beforeunload', (e) => {
  if (!session || !view || view.hostId !== you) return
  e.preventDefault()
  session.leave()
  setTimeout(() => window.close(), 400)
})

draw()
// The first window keeps the friends until it closes, then the next one gets them.
void navigator.locks.request('friends', { ifAvailable: true }, (lock) => {
  elsewhere = !lock
  draw()
}).then(() => navigator.locks.request('friends', async () => {
  elsewhere = false
  await startFriends()
  await new Promise(() => {})
})).catch((e) => log(`friends ${e instanceof Error ? e.name : e}`))
// The switch "Offline erscheinen" in another window.
addEventListener('storage', (e) => e.key === 'friends' && switchFriends())
void syncUpdate().then(() => root.querySelector<HTMLElement>('#update')?.showPopover())
