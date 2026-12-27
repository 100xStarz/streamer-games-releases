import type { Game } from '../games/game.ts'
import { MAX_PLAYERS, MIN_PLAYERS } from '../net/protocol.ts'
import type { PlayerView } from '../net/protocol.ts'
import { avatar } from './avatar.ts'
import { html } from './dom.ts'

const heading = (title: string, count: number, players: PlayerView[]) => html`<div class="line">
  <h1>${title} <small>(${count})</small></h1>
  <ul class="crowd" aria-label="In der Lobby">
    ${players.map((p) => html`<li class="portrait c${p.color} ${!p.connected && 'is-away'}" data-key="${p.id}" title="${p.name}" role="img" aria-label="${p.name}${!p.connected && ', offline'}">${avatar(p)}</li>`)}
  </ul>
  <small>${players.length} von ${MAX_PLAYERS} da</small>
</div>`

/** The wall of covers: one row up to six games, then two, then it scrolls. */
export function library(games: Pick<Game, 'id' | 'title' | 'cover' | 'min'>[], players: PlayerView[]) {
  const n = games.length
  const rows = n <= 6 ? 1 : 2
  return html`${heading('Alle Spiele', n, players)}
    <div class="fit"><div class="covers" style="--cols:${Math.min(8, Math.ceil(n / rows))};--rows:${rows}">
      ${games.map((g) => html`<button class="cover" data-do="game" data-id="${g.id}" aria-label="${g.title}, ${g.min ?? MIN_PLAYERS} bis ${MAX_PLAYERS} Personen">
        <img src="${g.cover}" alt="" /><span class="pill">${g.min ?? MIN_PLAYERS}–${MAX_PLAYERS} Personen</span>
      </button>`)}
    </div></div>`
}
