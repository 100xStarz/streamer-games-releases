import type { Mode, TeamsView } from '../games/shared.ts'
import { TEAM_NAMES } from '../games/shared.ts'
import { html } from './dom.ts'
import { icons } from './icons.ts'
import { nameOf, nameTag, points, portrait, ranking } from './table.ts'
import type { Table } from './table.ts'

/** Every team has a shape of its own, so nobody has to tell the colours apart. */
const SHAPES = [html`<circle cx="12" cy="12" r="9"/>`, html`<path d="M12 2 22 12 12 22 2 12z"/>`, html`<path d="M12 3 22.500 21h-21z"/>`, html`<rect x="3.500" y="3.500" width="17" height="17" rx="2"/>`]
export const teamShape = (team: number) => html`<svg class="shape t${team}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${SHAPES[team]}</svg>`
export const teamName = (team: number) => `Team ${TEAM_NAMES[team]}`
export const teamTag = (team: number) => html`<span class="teamtag">${teamShape(team)}<span>${teamName(team)}</span></span>`

/** A setting with a few choices. Only the host has buttons, everyone else reads the value. */
export const setting = (label: string, act: string, options: { value: number | string; text: string }[], current: number | string, t: Table) => html`<div class="setting" role="group" aria-label="${label}">
  <span>${label}</span>
  ${t.isHost && options.length > 1
    ? html`<div>${options.map(({ value, text }) => html`<button class="tool" data-act="${act}" data-id="${value}" data-value="${value}" aria-pressed="${value === current}">${text}</button>`)}</div>`
    : html`<strong>${options.find((o) => o.value === current)?.text ?? current}</strong>`}
</div>`

export const modeSetting = (mode: Mode, t: Table) => setting('Modus', 'mode', [{ value: 'alle', text: 'Alle gegen alle' }, { value: 'teams', text: 'Teams' }], mode, t)

/** The director has the buttons here that the host has elsewhere, and is not one of the players. */
export const directed = (directorId: string | null, t: Table): Table => ({ ...t, isHost: directorId === t.you, players: t.players.filter((p) => p.id !== directorId) })

export const teamTotals = (scores: number[], shown: (n: number) => string = points) => html`<ul aria-label="Teams">${scores.map((n, team) => html`<li class="t${team}" aria-label="${teamName(team)}, ${shown(n)}">${teamShape(team)}<span>${TEAM_NAMES[team]}</span><output class="${n < 0 && 'is-minus'}">${shown(n)}</output></li>`)}</ul>`

/** The end of a game: everyone on the podium, or the teams with everyone in a list beside it. */
export const ranks = (players: { id: string; score: number }[], teams: number[], t: Table, shown: (n: number) => string = points, note?: string) => {
  const single = players.map(({ id, score }) => ({ id, name: nameOf(t, id), score, picture: portrait(t, id) }))
  if (!teams.length) return ranking(single)
  return html`<div class="ranks">
    ${ranking(teams.map((score, team) => ({ id: `team-${team}`, name: teamName(team), score, shown: shown(score), picture: teamShape(team) })), undefined, note)}
    <section>${ranking(single, 'Einzelwertung')}</section>
  </div>`
}

export const teamCount = (v: TeamsView, t: Table) => html`${setting('Teams', 'teams', [2, 3, 4].map((value) => ({ value, text: String(value) })), v.lists.length, t)}
  ${t.isHost && html`<button class="tool" data-act="split">${icons.shuffle}<span>Zufällig aufteilen</span></button>`}`

/** Everyone picks a team. The host can send anyone on to the next one. */
export const teamPicker = ({ lists, free }: TeamsView, t: Table) => {
  const member = (id: string, next: number) => {
    const p = t.players.find((x) => x.id === id)
    return p && html`<li class="member c${p.color} ${!p.connected && 'is-away'}" data-key="${id}"><i></i>${nameTag(p.name)}
      ${t.isHost && html`<button class="tool" data-act="team" data-id="${id}" data-value="${next}" aria-label="${p.name} in ${teamName(next)} schieben" title="In ${teamName(next)} schieben">${icons.next}</button>`}</li>`
  }
  return html`<div class="teams" data-key="teams">
    <div class="free" aria-label="Noch ohne Team">
      <span>${free.length ? 'Noch ohne Team:' : 'Alle haben ein Team.'}</span>
      ${free.length > 0 && html`<ul>${free.map((id) => member(id, 0))}</ul>`}
    </div>
    <div class="lists">${lists.map((ids, team) => html`<section class="card team t${team}" aria-label="${teamName(team)}">
      <h2>${teamTag(team)}<small>${ids.length}</small></h2>
      ${ids.includes(t.you)
        ? html`<p class="mine">${icons.check}Dein Team</p>`
        : t.players.some((p) => p.id === t.you) && html`<button class="secondary" data-act="team" data-id="${t.you}" data-value="${team}">Beitreten</button>`}
      <ul>${ids.map((id) => member(id, (team + 1) % lists.length))}</ul>
    </section>`)}</div>
  </div>`
}

/** Why a game with teams cannot start yet. */
export const teamHint = ({ lists, free }: TeamsView, min: number, t: Table) => {
  const small = lists.findIndex((ids) => ids.filter((id) => t.players.some((p) => p.id === id && p.connected)).length < min)
  return free.length ? `${free.length > 1 ? `${free.length} Personen brauchen` : `${nameOf(t, free[0]!)} braucht`} noch ein Team.` : small >= 0 ? `${teamName(small)} braucht mindestens ${min === 1 ? 'eine Person' : `${min} Personen`}.` : null
}

export const hostOnly = (t: Table, content: unknown, otherwise: string) => (t.isHost ? content : html`<p class="note">${otherwise}</p>`)

export const cancel = (t: Table) => t.isHost && html`<div class="toolbox"><button class="tool" data-do="stop">${icons.leave}<span>Zur Lobby</span></button></div>`

export const endButton = (t: Table) => t.isHost && html`<button class="tool" data-act="end">${icons.end}<span>Beenden</span></button>`

/** After the last round: everyone back to the setup, or to the lobby. */
export const afterGame = (t: Table, who = 'Der Host') =>
  hostOnly(t, html`<p class="note">Noch eine Runde?</p>
    <button class="primary" data-act="again">${icons.restart}<span>Noch eine Runde</span></button>
    <button class="secondary" data-do="stop">${icons.leave}<span>Zur Lobby</span></button>`, `${who} entscheidet, wie es weitergeht.`)
