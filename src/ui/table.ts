import type { PlayerView } from '../net/protocol.ts'
import type { Timer } from '../games/game.ts'
import type { Pen } from '../games/eingeschult/pad.ts'
import { avatar } from './avatar.ts'
import { html } from './dom.ts'
import type { Html } from './dom.ts'
import { icons } from './icons.ts'

/** What every game screen gets from the app around it. */
export interface Table {
  you: string
  players: PlayerView[]
  /** Whether there is a webcam picture for this player. */
  live(p: PlayerView): boolean
  /** One step back, only for this player. */
  back: Html
  /** Camera and leave buttons. */
  tools: Html
  isHost: boolean
  /** The correction buttons are open, or a player is choosing whom to hand the question to. */
  adjusting: boolean
  /** What this player typed into the search field of a long list. */
  search: string
  /** The group this player looks at in a long list. */
  group: string
  /** The colour this player is mixing, from 0 to 1. Not `touched` until they do. */
  color: { h: number; s: number; v: number; touched: boolean }
  /** What this player draws with, and how their own canvas is. */
  pen: Pen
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
export const seats = (kind: string, label: string, tiles: unknown[], wide = false) => {
  const n = Math.max(1, tiles.length)
  // Over the whole window one row holds five people, two rows ten.
  const cols = wide ? (n <= 5 ? n : Math.ceil(n / 2)) : n <= 2 ? n : n <= 4 ? 2 : n <= 6 || n === 8 || n === 9 ? 3 : 4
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

/** `asking` is the question before a step that everyone notices. `open` is the id of an open list or panel, which is all it closes then. */
export const backButton = (enabled: boolean, asking: string | null = null, open: string | null = null) =>
  html`<button class="back ${asking && 'is-asking'}" data-do="back" ${open && html`popovertarget="${open}" popovertargetaction="hide"`} ${!enabled && html`disabled`}>${icons.back}<span>${asking ?? 'Zurück'}</span></button>`

/** `emblem` is the address of the game's own object, shown before its name. */
export const gameHeader = (title: string, info: string, t: Table, emblem: string) => html`<header>
  <div class="lead">${t.back}<div class="wordmark"><img class="emblem" src="${emblem}" alt="" /><span>${title}</span></div></div>
  <p class="phase" role="status">${info}</p>
  ${t.tools}
</header>`

export type Icon = keyof typeof icons

export const act = (act: string, icon: Icon, label: string, kind = 'tool', enabled = true) =>
  html`<button class="${kind}" data-act="${act}" ${!enabled && html`disabled`}>${icons[icon]}<span>${label}</span></button>`

/** Opens or closes the correction buttons on the tiles. Only changes this screen. */
export const adjustButton = (label: string, t: Table) =>
  html`<button class="tool" data-do="adjust" aria-pressed="${t.adjusting}">${icons.adjust}<span>${t.adjusting ? 'Fertig' : label}</span></button>`

export const points = (n: number) => String(n).replace('-', '−')

export const portrait = (t: Table, id: string) => {
  const p = t.players.find((x) => x.id === id)
  return html`<i class="portrait c${p?.color}">${p && avatar(p)}</i>`
}

/** Everyone or every team by score. Equal scores share the place. */
export function ranking(rows: { id: string; name: string; score: number; shown?: string; picture: Html }[], heading?: string, note?: string, podium = !heading) {
  const sorted = rows.toSorted((a, b) => b.score - a.score)
  const rank = (score: number) => sorted.findIndex((s) => s.score === score) + 1
  const winners = sorted.filter((s) => rank(s.score) === 1).map((s) => s.name)
  // The podium is for the end. A heading of its own means a list in between.
  const top = podium ? 3 : 0
  const rest = sorted.slice(top)
  const line = (s: (typeof sorted)[number]) => html`<output class="${s.score < 0 && 'is-minus'}">${s.shown ?? points(s.score)}</output>`
  return html`<div class="card ranking ${podium && 'has-podium'}" data-key="ranking">
    <h2>${heading ?? (winners.length > 1 ? `Gleichstand: ${winners.join(', ')}` : `${winners[0] ?? 'Niemand'} gewinnt`)}${note && html` <small>${note}</small>`}</h2>
    ${podium && html`<ol class="podium">
      ${sorted.slice(0, top).map((s) => html`<li class="rank-${rank(s.score)} ${rank(s.score) === 1 && 'is-first'}" data-key="${s.id}">${s.picture}<div class="step"><b>${rank(s.score)}.</b><span>${s.name}</span>${line(s)}</div></li>`)}
    </ol>`}
    ${rest.length > 0 && html`<ol start="${top + 1}" style="--rows:${Math.ceil(rest.length / (!top && rest.length > 5 ? 2 : 1))}">
      ${rest.map((s) => html`<li class="${rank(s.score) === 1 && 'is-first'}" data-key="${s.id}"><b>${rank(s.score)}.</b>${s.picture}<span>${s.name}</span>${line(s)}</li>`)}
    </ol>`}
  </div>`
}

/** For lines that have no room for the topic above the name. */
export const fullName = ({ name, topic }: { name: string; topic?: string | null }) => (topic ? `${topic}: ${name}` : name)

interface Choice { id: string; name: string; topic?: string }

/** One of the places that everyone fills together. `any` may remove what others picked. */
export function placeCard(i: number, c: Choice | null | undefined, owner: string | null, t: Table, any: boolean) {
  if (!c) return html`<li data-key="place-${i}"><span class="slot" role="img" aria-label="Platz ${i + 1}, noch frei"></span></li>`
  const by = t.players.find((x) => x.id === owner)
  const may = any || !owner || owner === t.you
  return html`<li data-key="place-${i}"><button class="card place ${by && `c${by.color}`}" data-key="${c.id}" data-act="unpick" data-id="${c.id}" aria-label="${fullName(c)}, ${by ? `von ${by.name}` : 'zufällig gezogen'}${may ? ', entfernen' : ''}" ${!may && html`disabled`}>
    ${c.topic && html`<small>${c.topic}</small>`}
    <strong>${c.name}</strong>
    <span class="by">${by ? html`<i></i>${by.name}` : 'Zufällig'}</span>
    ${may && icons.cross}
  </button></li>`
}

/** One entry of the list the places are filled from. */
export const choiceCard = (c: Choice, label: string, on: boolean, gone: boolean, full: boolean) =>
  // A picked one stays focusable, so the keyboard does not lose its place. Only the places remove.
  html`<button class="card topicpick ${gone && !on && 'is-gone'}" data-id="${c.id}" aria-label="${label}${gone && ', schon gespielt'}" aria-pressed="${on}" ${on ? html`aria-disabled="true"` : html`data-act="pick"`} ${!on && (gone || full) && html`disabled`}>
    <strong>${on && icons.check}${c.name}</strong>${gone && !on && html`<small>Schon gespielt</small>`}
  </button>`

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
