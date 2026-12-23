import type { Game, Topic } from '../games/game.ts'
import { MAX_PLAYERS, MIN_PLAYERS } from '../net/protocol.ts'
import type { PlayerView } from '../net/protocol.ts'
import { avatar } from './avatar.ts'
import { html } from './dom.ts'

const heading = (title: string, count: number, players: PlayerView[], extra: unknown = '') => html`<div class="line">
  <h1>${title} <small>(${count})</small></h1>
  ${extra}
  <ul class="crowd" aria-label="In der Lobby">
    ${players.map((p) => html`<li class="portrait c${p.color} ${!p.connected && 'is-away'}" data-key="${p.id}" title="${p.name}" role="img" aria-label="${p.name}${!p.connected && ', offline'}">${avatar(p)}</li>`)}
  </ul>
  <small>${players.length} von ${MAX_PLAYERS} da</small>
</div>`

/** The wall of covers: one row up to five games, then two, then it scrolls. */
export function library(games: Pick<Game, 'id' | 'title' | 'cover' | 'min'>[], players: PlayerView[]) {
  const n = games.length
  const rows = n <= 5 ? 1 : 2
  return html`${heading('Alle Spiele', n, players)}
    <div class="fit"><div class="covers" style="--cols:${Math.min(8, Math.ceil(n / rows))};--rows:${rows}">
      ${games.map((g) => html`<button class="cover" data-do="game" data-id="${g.id}" aria-label="${g.title}, ${g.min ?? MIN_PLAYERS} bis ${MAX_PLAYERS} Personen">
        <img src="${g.cover}" alt="" /><span class="pill">${g.min ?? MIN_PLAYERS}–${MAX_PLAYERS} Personen</span>
      </button>`)}
    </div></div>`
}

/** All topics of a game, sorted into columns like the wall they lead to. */
export function topicWall(topics: Topic[], chosen: string | null, players: PlayerView[]) {
  const pick = (t: Topic, kind: string) => html`<button class="${kind}" data-do="topic" data-id="${t.id}" aria-pressed="${t.id === chosen}" ${t.left === 0 && html`disabled`}>
    <strong>${t.name}</strong>${t.group && t.left < t.total && html`<small>${t.left ? `noch ${t.left} von ${t.total}` : 'Durchgespielt'}</small>`}
  </button>`
  const grouped = topics.filter((t) => t.group)
  const groups = [...new Set(grouped.map((t) => t.group))].map((name) => ({ name, topics: grouped.filter((t) => t.group === name) }))
  return html`${heading('Thema wählen', grouped.length, players, topics.filter((t) => !t.group).map((t) => pick(t, 'secondary')))}
    <div class="topics" style="--rows:${Math.max(...groups.map((g) => g.topics.length))}">
      ${groups.map((g) => html`<section aria-label="${g.name}"><h2>${g.name}</h2>${g.topics.map((t) => pick(t, 'card topicpick'))}</section>`)}
    </div>`
}
