import { html } from '../../ui/dom.ts'
import { icons } from '../../ui/icons.ts'
import { afterGame, cancel, endButton, hostOnly, setting, teamCount, teamHint, teamName, teamPicker, teamShape, teamTag } from '../../ui/setup.ts'
import type { SoundName } from '../../ui/sounds.ts'
import { act, face, gameHeader, nameOf, nameTag, points, ranking, timerRing } from '../../ui/table.ts'
import type { Table } from '../../ui/table.ts'
import { CLUE_MAX, JOKERS, SCALE, TEAM_MIN, TURNS } from './rules.ts'
import type { GleicheWelleView, Joker } from './rules.ts'

const emblem = new URL('./emblem.webp', import.meta.url).href

const JOKER: Record<Joker, { name: string; text: string; icon: ReturnType<typeof html> }> = {
  risiko: { name: 'Risiko', text: 'Genau +6, sonst −3', icon: icons.bolt },
  zweite: { name: 'Zweite Chance', text: 'Neues Thema zur Zahl', icon: icons.restart },
  schere: { name: 'Schere', text: 'Zwei falsche Zahlen weg', icon: icons.scissors },
}
const signed = (n: number) => (n > 0 ? `+${n}` : points(n))
const said = (n: number) => `${signed(n)} ${Math.abs(n) === 1 ? 'Punkt' : 'Punkte'}`

function statusOf(v: GleicheWelleView) {
  if (v.phase === 'setup') return 'Teams wählen'
  if (v.phase === 'over') return 'Spielende'
  return v.playoff ? `Stechen, ${teamName(v.team)}` : `Zug ${v.lap} von ${v.turns}, ${teamName(v.team)}`
}

const setup = (v: GleicheWelleView, t: Table) => html`<div class="options-page" data-key="setup">
  <div class="settings">
    ${setting('Züge pro Team', 'turns', TURNS.map((value) => ({ value, text: String(value) })), v.turns, t)}
    ${teamCount(v.setup!, t)}
  </div>
  ${teamPicker(v.setup!, t)}
</div>`

/** A team at the edge of the screen: score, jokers and faces. */
function panel(v: GleicheWelleView, t: Table, team: number, half: boolean) {
  const { ids, score, used } = v.teams[team]!
  const cols = half ? (ids.length <= 2 ? 1 : 2) : ids.length <= 5 ? 1 : 2
  return html`<section class="crew t${team} ${v.team === team && 'is-up'}" data-key="team-${team}" aria-label="${teamName(team)}, ${points(score)} Punkte${v.team === team && ', am Zug'}">
    <header>
      <h2>${teamTag(team)}</h2><output class="${score < 0 && 'is-minus'}">${points(score)}</output>
      <ul aria-label="Joker">${JOKERS.map((j) => html`<li class="${used.includes(j) && 'is-used'}" role="img" aria-label="${JOKER[j].name}, ${used.includes(j) ? 'verbraucht' : 'noch da'}" title="${JOKER[j].name}">${JOKER[j].icon}</li>`)}</ul>
    </header>
    <div class="fit"><ul class="seats" style="--cols:${cols};--rows:${Math.ceil(ids.length / cols)}">${ids.map((id) => {
      const p = t.players.find((x) => x.id === id)
      return p && html`<li class="tile c${p.color} ${v.giver === id && 'is-active'} ${!p.connected && 'is-away'}" data-key="${id}">
        ${face(p, t)}
        ${v.confirmed.includes(id) && html`<span class="mark is-done" role="img" aria-label="Hat bestätigt">${icons.check}</span>`}
        ${v.giver === id && html`<span class="mark is-giver">Hinweis</span>`}
        <div class="nameplate">${nameTag(p.name)}</div>
      </li>`
    })}</ul></div>
  </section>`
}

/** The number is covered and shows only while the card is held, because people stream their screen. */
const secret = (v: GleicheWelleView) => html`<button class="mycard number" data-key="number" aria-label="Die geheime Zahl. Halten zum Ansehen.">
  <span class="back">${icons.reveal}<span>Zahl: halten zum Ansehen</span></span>
  <span class="front"><strong>${v.number}</strong></span>
</button>`

function scale(v: GleicheWelleView) {
  const { low, high } = v.topic!
  const mine = v.phase === 'guess' && v.role === 'guesser'
  const shown = v.phase === 'reveal'
  return html`<div class="scale" data-key="scale">
    <div class="dial"><i class="needle ${v.marker === null && 'is-off'}" style="--n:${v.marker ?? 1}" aria-hidden="true"></i>
    <ol aria-label="Skala von 1 bis 10">${SCALE.map((n) => {
      const cut = v.removed.includes(n)
      const at = v.marker === n
      return html`<li style="--n:${n}" class="${at && 'is-marked'} ${cut && 'is-cut'} ${shown && v.number === n && 'is-hit'}">
        <button data-act="mark" data-value="${n}" aria-pressed="${at}" aria-label="${n}${cut ? ', fällt weg' : ''}" ${(!mine || cut) && html`disabled`}>${n}</button>
        ${shown && v.number === n && html`<span class="flag">Gesucht</span>`}
      </li>`
    })}</ol></div>
    <p><span>1 = ${low}</span><span>10 = ${high}</span></p>
  </div>`
}

function middle(v: GleicheWelleView, t: Table) {
  const giver = nameOf(t, v.giver)
  if (v.phase === 'skip') return html`<div class="card wave is-skipped" data-key="skip">
    <h1>${teamName(v.team)} setzt aus</h1>
    <p>${v.skipped === 'zeit' ? 'In 60 Sekunden kam kein Hinweis.' : 'Es sind nicht genug Leute aus dem Team da.'} Das gibt 0 Punkte.</p>
    ${hostOnly(t, act('next', 'next', 'Weiter', 'primary'), 'Der Host macht gleich weiter.')}
  </div>`
  const { name, low, high } = v.topic!
  const line =
    v.phase === 'reveal' ? null
    : v.phase === 'clue' ? (v.role === 'giver' ? 'Tipp einen Hinweis, der zu deiner Zahl passt.' : `${giver} sucht einen Hinweis.`)
    : v.role === 'guesser' ? (v.marker === null ? 'Beratet euch und klickt auf eine Zahl.' : 'Alle im Team müssen bestätigen.')
    : v.role === 'giver' ? 'Dein Team rät. Verrate nichts!'
    : `${teamName(v.team)} rät.`
  return html`<div class="card wave" data-key="wave">
    <header>
      <div><h1>${name}</h1><p>${low} bis ${high}</p></div>
      ${v.timer && timerRing(v.timer, t)}
    </header>
    <div class="say">
      ${v.phase === 'clue' && v.role === 'giver'
        ? html`<form class="clue" data-say="clue" data-key="clue-${name}">
            <label for="clue">Dein Hinweis</label>
            <div class="row"><input id="clue" name="clue" maxlength="${CLUE_MAX}" autocomplete="off" spellcheck="false" ${v.problem && html`aria-invalid="true" aria-describedby="clue-problem"`} /><button class="primary">Senden</button></div>
            <p class="error" id="clue-problem" role="alert">${v.problem ?? ''}</p>
          </form>`
        : v.clue
          ? html`<blockquote class="${v.clue.length > 22 && 'is-long'}" data-key="${v.clue}">${v.clue}</blockquote>`
          : html`<p class="thinking" data-key="thinking">…</p>`}
    </div>
    ${scale(v)}
    <footer>
      ${v.phase === 'reveal'
        ? html`<p class="gain ${v.points! > 0 ? 'is-plus' : v.points! < 0 && 'is-minus'}" role="status">${said(v.points!)}</p>
            ${v.joker === 'risiko' && html`<span class="played">${icons.bolt}Risiko</span>`}
            ${hostOnly(t, act('next', 'next', 'Weiter', 'primary'), 'Der Host macht gleich weiter.')}`
        : html`<p class="line" role="status">${line}</p>
            ${v.number !== null && secret(v)}
            ${v.phase === 'guess' && v.role === 'guesser' && html`<button class="primary" data-act="confirm" ${(v.marker === null || v.confirmed.includes(t.you)) && html`disabled`}>${icons.check}<span>${v.confirmed.includes(t.you) ? 'Bestätigt' : 'Bestätigen'}</span></button>`}
            ${v.joker && html`<span class="played">${JOKER[v.joker].icon}${JOKER[v.joker].name}</span>`}`}
    </footer>
    ${v.phase === 'guess' && v.role === 'guesser' && html`<div class="jokers" role="group" aria-label="Joker, einer pro Zug">${JOKERS.map((j) => {
      const used = v.teams[v.team]!.used.includes(j)
      const gone = j === 'zweite' && !t.players.find((p) => p.id === v.giver)?.connected
      return html`<button class="tool" data-act="joker" data-id="${j}" ${(used || v.joker || gone) && html`disabled`}>${JOKER[j].icon}<span><b>${JOKER[j].name}</b><small>${used ? 'Verbraucht' : JOKER[j].text}</small></span></button>`
    })}</div>`}
  </div>`
}

export function gleicheWelleScreen(v: GleicheWelleView, t: Table) {
  if (v.phase === 'setup' || v.phase === 'over') {
    const hint = v.setup && teamHint(v.setup, TEAM_MIN, t)
    return html`<main class="play gleichewelle has-bar" data-key="gleichewelle">
      ${gameHeader('Gleiche Welle', statusOf(v), t, emblem)}
      <section class="stage">${v.phase === 'setup' ? setup(v, t) : ranking(v.teams.flatMap(({ ids, score }, team) => (ids.length ? [{ id: `team-${team}`, score, name: teamName(team), picture: teamShape(team) }] : [])))}</section>
      <aside class="desk is-mine" aria-label="Steuerung">
        ${v.phase === 'over' ? afterGame(t) : html`
          ${hostOnly(t, html`<p class="note">${hint ?? 'Alles bereit.'}</p>${act('begin', 'next', 'Los geht’s', 'primary', v.fits)}`, hint ?? 'Der Host startet gleich.')}
          ${cancel(t)}`}
      </aside>
    </main>`
  }
  const teams = v.teams.flatMap(({ ids }, team) => (ids.length ? [team] : []))
  // Two teams face each other. With more of them the first two stand on the left.
  const split = teams.length === 2 ? 1 : 2
  const side = (list: number[], half: boolean) => html`<div class="side ${half && 'is-split'}">${list.map((team) => panel(v, t, team, half))}</div>`
  return html`<main class="play gleichewelle is-running" data-key="gleichewelle-running">
    ${gameHeader('Gleiche Welle', statusOf(v), { ...t, tools: html`<div class="tools">${endButton(t)}${t.tools}</div>` }, emblem)}
    ${side(teams.slice(0, split), split === 2)}
    <section class="stage">${middle(v, t)}</section>
    ${side(teams.slice(split), teams.length > 3)}
  </main>`
}

export function gleicheWelleSound(a: GleicheWelleView, b: GleicheWelleView): SoundName | null {
  if (a.phase === 'clue' && b.phase === 'guess') return 'buzz'
  if (b.phase === 'skip' && a.phase !== 'skip') return 'time'
  return a.phase === 'guess' && b.phase === 'reveal' ? (b.points! > 0 ? 'right' : 'wrong') : null
}
