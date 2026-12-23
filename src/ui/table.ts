import type { PlayerView } from '../net/protocol.ts'
import type { Timer } from '../games/game.ts'
import { avatar } from './avatar.ts'
import { html } from './dom.ts'
import type { Html } from './dom.ts'
import { icons, logo } from './icons.ts'

/** What every game screen gets from the app around it. */
export interface Table {
  you: string
  players: PlayerView[]
  /** Whether there is a webcam picture for this player. */
  live(p: PlayerView): boolean
  /** Camera and leave buttons. */
  tools: Html
  isHost: boolean
  /** The correction buttons are open, or a player is choosing whom to hand the question to. */
  adjusting: boolean
  /** The narrator's voice is on, on this PC. */
  voice: boolean
  /** Milliseconds since this view arrived, for running clocks. */
  age: number
}

export const secondsLeft = (timer: Timer, age: number) => Math.ceil(Math.max(0, timer.left - (timer.running ? age : 0)) / 1000)

export const face = (p: PlayerView, t: Table) => html`<div class="face">
  ${t.live(p) ? html`<video data-player="${p.id}" class="${p.id === t.you && 'mirror'}" autoplay muted playsinline></video>` : avatar(p)}
  ${!p.connected && html`<span class="away">Offline</span>`}
</div>`

// Long names switch to the narrow cut of the font, so they fit without being cut off.
export const nameTag = (name: string) => html`<strong class="${name.length > 9 && 'is-long'}">${name}</strong>`

/** Straight picture tiles in centred rows, as large as the space allows: 3-3-2 for eight people. */
export const seats = (kind: string, label: string, tiles: unknown[]) => {
  const n = Math.max(1, tiles.length)
  const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 || n === 8 || n === 9 ? 3 : 4
  return html`<div class="fit"><ul class="seats ${kind}" style="--cols:${cols};--rows:${Math.ceil(n / cols)}" aria-label="${label}">${tiles}</ul></div>`
}

/** Only the host gets this: a button that opens the list of everyone else. The browser opens and closes it. */
export const roster = (players: PlayerView[], you: string, asked: string | null) => {
  const others = players.filter((p) => p.id !== you)
  return html`<button class="quiet" popovertarget="roster">${icons.people}<span>Personen</span></button>
  <div class="roster" id="roster" popover aria-label="Personen">
    ${others.length ? html`<ul>${others.map((p) => html`<li class="c${p.color}" data-key="${p.id}">
      <i class="portrait c${p.color}">${avatar(p)}</i>
      <span>${nameTag(p.name)}${!p.connected && html`<small>Offline</small>`}</span>
      <button class="tool ${asked === p.id && 'no'}" data-do="kick" data-id="${p.id}" aria-label="${p.name} ${asked === p.id ? 'wirklich rauswerfen?' : 'rauswerfen'}">${asked === p.id ? 'Wirklich?' : 'Rauswerfen'}</button>
    </li>`)}</ul>` : html`<p>Noch ist niemand da.</p>`}
  </div>`
}

export const nameOf = (t: Table, id: string | null) => t.players.find((p) => p.id === id)?.name ?? ''

export const names = (t: Table, ids: string[], word: string) => {
  const list = ids.map((id) => nameOf(t, id))
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} ${word} ${list.at(-1)}` : list.join()
}

export function timerRing(timer: Timer, t: Table) {
  const left = secondsLeft(timer, t.age)
  return html`<div class="timer ${left <= 5 && 'is-low'} ${left > 99 && 'is-long'}" role="timer" aria-label="Noch ${left} Sekunden">
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="34"/>
      <circle cx="40" cy="40" r="34" pathLength="100" stroke-dasharray="${Math.round((left * 100_000) / timer.total)} 100"/>
    </svg>
    <strong>${left > 99 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : left}</strong>
    ${!timer.running && html`<small>Pause</small>`}
  </div>`
}

export const gameHeader = (title: string, info: string, t: Table) => html`<header>
  <div class="wordmark">${logo}<span>${title}</span></div>
  <p class="phase" role="status">${info}</p>
  ${t.tools}
</header>`

export type Icon = keyof typeof icons

export const act = (act: string, icon: Icon, label: string, kind = 'tool', enabled = true) =>
  html`<button class="${kind}" data-act="${act}" ${!enabled && html`disabled`}>${icons[icon]}<span>${label}</span></button>`

/** Opens or closes the correction buttons on the tiles. Only changes this screen. */
export const adjustButton = (label: string, t: Table) =>
  html`<button class="tool" data-do="adjust" aria-pressed="${t.adjusting}">${icons.adjust}<span>${t.adjusting ? 'Fertig' : label}</span></button>`

export const toLobby = html`<button class="primary" data-do="stop">${icons.leave}<span>Zur Lobby</span></button>`

/** The director's own corner of the table. Players see the person, the director also gets the controls. */
export const desk = (directorId: string | null, t: Table, content: unknown) => {
  const p = t.players.find((x) => x.id === directorId)
  return html`<aside class="desk ${directorId === t.you && 'is-mine'}" aria-label="Spielleitung">
    ${p && html`<div class="seat c${p.color}" data-key="${p.id}">
      ${face(p, t)}
      <div class="nameplate">${nameTag(p.name)}<small>Spielleitung</small></div>
    </div>`}
    ${content}
  </aside>`
}

export const answerCard = (answer: string | null, accepted: string[]) => html`<div class="answer">
  <small>Antwort, nur für dich</small>
  <strong>${answer ?? 'Noch keine Frage offen'}</strong>
  ${accepted.length > 0 && html`<p>Zählt auch: ${accepted.join(', ')}</p>`}
</div>`

export const questionCard = (topic: string, text: string, answer: string | null) => html`<article class="card question ${text.length > 95 && 'is-long'}" data-key="${text}">
  <p class="topic">${topic}</p>
  <h2>${text}</h2>
  ${answer && html`<p class="solution">${icons.check}<strong>${answer}</strong></p>`}
</article>`
