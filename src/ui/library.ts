import type { Game } from '../games/game.ts'
import { MAX_PLAYERS, MIN_PLAYERS } from '../net/protocol.ts'
import type { PlayerView } from '../net/protocol.ts'
import { avatar } from './avatar.ts'
import { html } from './dom.ts'
import { icons } from './icons.ts'

/** The set of a game behind the whole window. The last of the list is on top and fades in when its key is new. */
export const backdrop = (list: { key: string; game: Pick<Game, 'world'> }[]) => html`<div class="worlds" aria-hidden="true" data-key="worlds">
  ${list.map(({ key, game }) => html`<img src="${game.world}" alt="" data-key="${key}" />`)}
</div>`

/** The wall of covers, and in large type the game that is being looked at. */
export function library(games: Pick<Game, 'id' | 'title' | 'tagline' | 'cover' | 'min'>[], players: PlayerView[], shownId?: string | null) {
  const n = games.length
  const rows = n <= 3 ? 1 : n <= 8 ? 2 : 3
  const shown = games.find((g) => g.id === shownId) ?? games[0]!
  const count = (g: Pick<Game, 'min'>) => `${g.min ?? MIN_PLAYERS} bis ${MAX_PLAYERS} Personen`
  return html`<section class="showcase">
      <div class="billing" data-key="${shown.id}" aria-hidden="true">
        <h1 class="${shown.title.length > 11 && 'is-long'}">${shown.title}</h1>
        <p>${shown.tagline}</p>
        <span class="count">${icons.people}${count(shown)}</span>
      </div>
      <div class="gathered">
        <p>In der Lobby: ${players.length} von ${MAX_PLAYERS}</p>
        <ul class="crowd" aria-label="In der Lobby">
          ${players.map((p) => html`<li class="portrait c${p.color} ${!p.connected && 'is-away'}" data-key="${p.id}" title="${p.name}" role="img" aria-label="${p.name}${!p.connected && ', offline'}">${avatar(p)}</li>`)}
        </ul>
      </div>
    </section>
    <section class="shelf">
      <h2>Alle Spiele <small>(${n})</small></h2>
      <div class="fit"><div class="covers" style="--cols:${Math.ceil(n / rows)};--rows:${rows}">
        ${games.map((g) => html`<button class="cover ${g === shown && 'is-shown'}" data-do="game" data-id="${g.id}" aria-label="${g.title}, ${count(g)}. ${g.tagline}"><img src="${g.cover}" alt="" /></button>`)}
      </div></div>
    </section>`
}
