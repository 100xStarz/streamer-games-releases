import { html } from '../../ui/dom.ts'
import { icons } from '../../ui/icons.ts'
import { afterGame, cancel, endButton, hostOnly, setting, teamCount, teamHint, teamName, teamPicker, teamShape, teamTag } from '../../ui/setup.ts'
import type { SoundName } from '../../ui/sounds.ts'
import { act, face, gameHeader, nameOf, nameTag, points, portrait, ranking, timerRing } from '../../ui/table.ts'
import type { Table } from '../../ui/table.ts'
import { categories, ROUNDS } from './rules.ts'
import type { HoeherTieferView, Mode, Pick } from './rules.ts'

const emblem = new URL('./emblem.webp', import.meta.url).href

const MODES: Record<Mode, string> = { solo: 'Solo', alle: 'Jeder gegen jeden', teams: 'Teams' }
const number = new Intl.NumberFormat('de-DE')
const WORDS = { 1: 'Höher', '-1': 'Tiefer' }
const arrow = (pick: Pick) => (pick === 1 ? icons.up : icons.down)
const note = (text: unknown) => html`<p class="note">${text}</p>`
const streak = (n: number) => `${n} richtig`

function statusOf(v: HoeherTieferView) {
  if (v.phase === 'setup') return 'Modus und Kategorien wählen'
  if (v.phase === 'over') return 'Spielende'
  return `${v.mode === 'solo' ? `Runde ${v.round}` : `Runde ${v.round} von ${v.rounds}`}, ${v.category!.name}`
}

const setup = (v: HoeherTieferView, t: Table) => html`<div class="options-page" data-key="setup">
  <div class="settings">
    ${setting('Modus', 'mode', v.modes.map((value) => ({ value, text: MODES[value] })), v.mode, t)}
    ${v.mode !== 'solo' && setting('Runden', 'rounds', ROUNDS.map((value) => ({ value, text: String(value) })), v.rounds, t)}
    ${v.mode === 'teams' && teamCount(v.teams, t)}
  </div>
  <section class="pool" aria-label="Kategorien">
    <h2>Kategorien ${t.isHost && html`<button class="tool" data-act="all" ${v.chosen.length === categories.length && html`disabled`}>${icons.shuffle}<span>Alle mischen</span></button>`}</h2>
    <div class="${v.mode === 'teams' && 'is-dense'}">${categories.map((c) => {
      const on = v.chosen.includes(c.id)
      const inner = html`<strong>${c.name}</strong><small>${c.question}</small>`
      return t.isHost
        ? html`<button class="card topicpick" data-act="category" data-id="${c.id}" aria-pressed="${on}">${inner}</button>`
        : html`<div class="card topicpick ${on ? 'is-on' : 'is-off'}">${inner}</div>`
    })}</div>
  </section>
  ${v.mode === 'teams' && teamPicker(v.teams, t)}
</div>`

/** One long word gets narrower letters instead of a break in the middle. */
const title = (name: string) => html`<h2 class="${name.split(/[ -]/).some((w) => w.length > 13) && 'is-long'}">${name}</h2>`
const value = (n: number, unit: string, counts: boolean) =>
  html`<p class="value ${number.format(n).length > 9 && 'is-long'}"><output ${counts && html`data-count="${n}"`}>${number.format(n)}</output><small>${unit}</small></p>`
const origin = ({ year, source }: { year: number; source: string }) => html`<p class="origin">Stand ${year}, ${new URL(source).hostname.replace('www.', '')}</p>`

function duel(v: HoeherTieferView, t: Table) {
  const { left, right, category } = v
  const me = v.players.find((p) => p.id === t.you)
  const open = v.phase === 'pick'
  const choice = (pick: Pick) => html`<button class="secondary" data-act="pick" data-delta="${pick}" aria-pressed="${me!.pick === pick}" ${!open && html`disabled`}>${arrow(pick)}<span>${WORDS[pick]}</span></button>`
  return html`<div class="duel" data-key="duel">
    <header><h1>${category!.question}</h1><p>${category!.metric}</p></header>
    ${v.scores.length > 0 && board(v)}
    <article class="card item" data-key="${left!.name}">
      ${title(left!.name)}
      ${value(left!.value, category!.unit, false)}
      ${origin(left!)}
    </article>
    <article class="card item is-open ${'value' in right! && 'is-turned'}" data-key="${right!.name}">
      ${title(right!.name)}
      ${'value' in right! ? value(right.value, category!.unit, true) : html`<p class="value"><output>?</output><small>${category!.unit}</small></p>`}
      ${open && (me ? html`<div class="pair">${choice(1)}${choice(-1)}</div>` : html`<p class="origin">Du schaust zu.</p>`)}
      ${'value' in right! && html`<div class="foot"><p class="verdict">${arrow(v.answer!)}${WORDS[v.answer!]}</p>${origin(right)}</div>`}
    </article>
  </div>`
}

function player(v: HoeherTieferView, t: Table, { id, team, score, picked, pick, speaker }: HoeherTieferView['players'][number]) {
  const p = t.players.find((x) => x.id === id)
  if (!p) return ''
  const shown = v.phase === 'reveal'
  const right = shown && pick === v.answer
  const mark = pick
    ? html`<span class="mark ${shown ? (right ? 'is-right' : 'is-wrong') : 'is-mine'}">${arrow(pick)}${WORDS[pick]}</span>`
    : shown ? html`<span class="mark">Keine Wahl</span>` : picked && html`<span class="mark is-mine" role="img" aria-label="Hat gewählt">${icons.check}</span>`
  return html`<li class="tile c${p.color} ${!p.connected && 'is-away'} ${shown && 'is-shown'}" data-key="${id}">
    ${face(p, t)}
    ${mark}
    ${speaker && html`<span class="speaker" role="img" aria-label="Spricht für das Team" title="Bei Gleichstand zählt diese Stimme">${icons.crown}</span>`}
    <div class="nameplate">${nameTag(p.name)}${team === null ? html`<output class="score">${score}</output>` : html`<small>${teamShape(team)}</small>`}</div>
  </li>`
}

const board = (v: HoeherTieferView) => html`<ul class="scores" aria-label="Punkte der Teams">${v.scores.map(({ score, pick }, team) => html`<li>
  ${teamTag(team)}<output>${points(score)}</output>
  ${v.phase === 'reveal' && html`<small class="${pick === v.answer ? 'is-right' : 'is-wrong'}">${pick ? html`${pick === v.answer ? icons.check : icons.cross}${WORDS[pick]}` : 'Keine Wahl'}</small>`}
</li>`)}</ul>`

function controls(v: HoeherTieferView, t: Table) {
  const me = v.players.find((p) => p.id === t.you)
  if (v.phase === 'setup') {
    const hint = !v.chosen.length ? 'Wähl mindestens eine Kategorie.' : v.mode === 'teams' ? teamHint(v.teams, 1, t) : null
    return html`${v.mode === 'solo' && note(html`Dein Rekord mit dieser Auswahl:<br><b>${streak(v.best)}</b>`)}
      ${hostOnly(t, html`${hint ? note(hint) : v.mode !== 'solo' && note('Alles bereit.')}${act('begin', 'next', 'Los geht’s', 'primary', v.fits)}`, hint ?? 'Der Host startet gleich.')}
      ${cancel(t)}`
  }
  if (v.phase === 'over') return afterGame(t)
  const right = me && (me.team === null ? me.pick : v.scores[me.team]!.pick) === v.answer
  const say =
    v.phase === 'reveal'
      ? !me ? `Richtig war: ${WORDS[v.answer!]}` : right ? 'Richtig!' : v.mode === 'solo' ? 'Leider falsch.' : me.pick || me.team !== null ? 'Falsch.' : 'Zu spät.'
      : v.mode === 'teams' && me ? (me.speaker ? 'Du sprichst fürs Team. Bei Gleichstand zählt deine Wahl.' : 'Die Mehrheit im Team zählt.')
      : v.mode === 'solo' ? 'Der erste Fehler beendet deine Serie.' : me?.pick ? 'Deine Wahl steht. Du kannst sie noch ändern.' : null
  return html`${v.timer && timerRing(v.timer, t)}
    ${v.mode === 'solo' && html`<dl class="streak"><dt>Serie</dt><dd>${me?.score ?? v.players[0]?.score}</dd><dt>${v.record ? 'Neuer Rekord' : 'Rekord'}</dt><dd>${v.best}</dd></dl>`}
    ${say && html`<p class="note ${v.phase === 'reveal' && `is-verdict ${me && (right ? 'is-right' : 'is-wrong')}`}">${say}</p>`}
    ${t.isHost && html`${v.phase === 'reveal' && act('next', 'next', 'Weiter', 'primary')}<div class="toolbox">${endButton(t)}</div>`}`
}

const results = (v: HoeherTieferView, t: Table) =>
  v.mode === 'solo'
    ? ranking(v.players.map(({ id, score }) => ({ id, score, name: nameOf(t, id), picture: portrait(t, id) })), v.record ? `Neuer Rekord: ${streak(v.best)}` : `${streak(v.players[0]?.score ?? 0)}, Rekord ${v.best}`, undefined, true)
    : v.mode === 'teams'
      ? ranking(v.scores.map(({ score }, team) => ({ id: `team-${team}`, score, name: teamName(team), picture: teamShape(team) })))
      : ranking(v.players.map(({ id, score }) => ({ id, score, name: nameOf(t, id), picture: portrait(t, id) })))

export function hoeherTieferScreen(v: HoeherTieferView, t: Table) {
  const running = v.phase === 'pick' || v.phase === 'reveal'
  const people = v.mode === 'teams' ? v.players.toSorted((a, b) => a.team! - b.team!) : v.players
  return html`<main class="play hoehertiefer ${!running && 'has-bar'}" data-key="hoehertiefer">
    ${gameHeader('Höher oder Tiefer', statusOf(v), t, emblem)}
    <section class="stage">${v.phase === 'setup' ? setup(v, t) : v.phase === 'over' ? results(v, t) : duel(v, t)}</section>
    <aside class="desk is-mine" aria-label="Steuerung">${controls(v, t)}</aside>
    ${running && html`<ul class="strip" aria-label="Alle Spieler">${people.map((p) => player(v, t, p))}</ul>`}
  </main>`
}

export function hoeherTieferSound(a: HoeherTieferView, b: HoeherTieferView, you: string): SoundName | null {
  if (a.phase !== 'pick' || b.phase !== 'reveal') return null
  const me = b.players.find((p) => p.id === you)
  if (!me) return null
  return (me.team === null ? me.pick : b.scores[me.team]!.pick) === b.answer ? 'right' : 'wrong'
}
