import { TEAM_NAMES } from '../shared.ts'
import { html } from '../../ui/dom.ts'
import { icons } from '../../ui/icons.ts'
import { afterGame, cancel, hostOnly, setting, teamCount, teamHint, teamName, teamPicker, teamShape } from '../../ui/setup.ts'
import type { SoundName } from '../../ui/sounds.ts'
import { act, adjustButton, answerCard, desk, face, gameHeader, nameOf, nameTag, points, portrait, ranking, seats, toLobby } from '../../ui/table.ts'
import type { Table } from '../../ui/table.ts'
import { JOKERS, PLAYERS_MIN, QUESTIONS, TEAM_MIN, worth } from './rules.ts'
import type { Joker, PlayerState, SteilkurveView } from './rules.ts'

const LETTERS = 'ABCD'
const JOKER: Record<Joker, { name: string; the: string; text: string; icon: ReturnType<typeof html> }> = {
  halb: { name: '50/50', the: '50/50', text: 'Zwei falsche weg', icon: icons.half },
  spion: { name: 'Spion', the: 'den Spion', text: 'Alle Antworten sehen', icon: icons.spy },
  risiko: { name: 'Risiko', the: 'das Risiko', text: 'Doppelt oder minus', icon: icons.bolt },
}
const signed = (n: number) => (n > 0 ? `+${n}` : points(n))
const count = (n: number) => `${points(n)} ${Math.abs(n) === 1 ? 'Punkt' : 'Punkte'}`
const teamScore = (v: SteilkurveView, n: number) => (v.average ? n.toFixed(1).replace('-', '−').replace('.', ',') : points(n))

const emblem = new URL('./emblem.webp', import.meta.url).href

const myself = (v: SteilkurveView, t: Table) => v.players.find((p) => p.id === t.you)
/** Players who are still thinking and could answer. */
const openOnes = (v: SteilkurveView, t: Table) => v.players.filter((p) => !p.locked && t.players.some((x) => x.id === p.id && x.connected)).length

function statusOf(v: SteilkurveView) {
  if (v.phase === 'setup') return 'Vor dem Start'
  if (v.phase === 'over') return 'Spielende'
  return v.phase === 'reveal' ? 'Auflösung' : `${v.players.filter((p) => p.locked).length} von ${v.players.length} haben geantwortet`
}

/** The director has the buttons here that the host has elsewhere, and is not one of the players. */
const directed = (v: SteilkurveView, t: Table): Table => ({ ...t, isHost: v.directorId === t.you, players: t.players.filter((p) => p.id !== v.directorId) })

const setup = (v: SteilkurveView, t: Table) => html`<div class="options-page" data-key="setup">
  <div class="settings">
    ${setting('Modus', 'mode', [{ value: 'alle', text: 'Alle gegen alle' }, { value: 'teams', text: 'Teams' }], v.mode, t)}
    ${v.setup && teamCount(v.setup, t)}
  </div>
  ${v.setup ? teamPicker(v.setup, t) : seats('tiles', 'Es spielen', t.players.map((p) => html`<li class="tile c${p.color} ${!p.connected && 'is-away'}" data-key="${p.id}">${face(p, t)}<div class="nameplate">${nameTag(p.name)}</div></li>`))}
</div>`

const ranks = (v: SteilkurveView, t: Table) => {
  const single = v.players.map((p) => ({ id: p.id, name: nameOf(t, p.id), score: p.score, picture: portrait(t, p.id) }))
  if (!v.teams.length) return ranking(single)
  return html`<div class="ranks">
    ${ranking(v.teams.map((score, team) => ({ id: `team-${team}`, name: teamName(team), score, shown: teamScore(v, score), picture: teamShape(team) })), undefined, v.average ? 'Ø pro Person' : undefined)}
    <section>${ranking(single, 'Einzelwertung')}</section>
  </div>`
}

const ladder = (v: SteilkurveView) => html`<ol class="ladder" aria-label="Frage ${v.number} von ${QUESTIONS}">
  ${Array.from({ length: QUESTIONS }, (_, i) => html`<li style="--n:${i}" class="${i + 1 < v.number && 'is-done'}" ${i + 1 === v.number && html`aria-current="step"`}>${worth(i + 1)}</li>`)}
</ol>`

const top = (v: SteilkurveView) => html`<div class="top">
  <p class="number"><span>Frage ${v.number} von ${QUESTIONS}</span><strong>${count(v.value)}</strong></p>
  ${v.teams.length > 0 && html`<div class="totals">
    ${v.average && html`<small>Ø pro Person</small>`}
    <ul aria-label="Teams">${v.teams.map((n, team) => html`<li class="t${team}" aria-label="${teamName(team)}, ${teamScore(v, n)}">${teamShape(team)}<span>${TEAM_NAMES[team]}</span><output class="${n < 0 && 'is-minus'}">${teamScore(v, n)}</output></li>`)}</ul>
  </div>`}
</div>`

function answer(v: SteilkurveView, t: Table, text: string, i: number, may: boolean) {
  const cut = v.removed.includes(i)
  const mine = myself(v, t)?.pick === i
  const right = v.phase === 'reveal' && v.right === i
  // Before the reveal this list is empty for everyone but the director and the spy.
  const by = v.players.filter((p) => p.pick === i && (v.phase === 'reveal' || v.directorId === t.you || !t.adjusting && p.id !== t.you))
  return html`<li><button class="option ${mine && 'is-mine'} ${cut && 'is-cut'} ${right && 'is-right'} ${v.phase === 'reveal' && !right && 'is-off'} ${text.length > 18 && 'is-long'}" data-act="answer" data-value="${i}" ${(!may || cut) && html`disabled`}
      aria-label="${LETTERS[i]}: ${text}${cut ? ', fällt weg' : ''}${mine ? ', deine Antwort' : ''}${right ? ', richtig' : ''}">
      <b>${LETTERS[i]}</b><span>${text}</span>${right && icons.check}
    </button>
    ${mine && html`<small class="own">${icons.lock}Deine Antwort</small>`}
    ${by.length > 0 && html`<ul class="by" aria-label="Gewählt von">${by.map((p) => html`<li role="img" aria-label="${nameOf(t, p.id)}" title="${nameOf(t, p.id)}" data-key="${p.id}">${portrait(t, p.id)}</li>`)}</ul>`}
  </li>`
}

function middle(v: SteilkurveView, t: Table) {
  const { text, answers } = v.question!
  const me = myself(v, t)
  const may = v.phase === 'question' && !!me && !me.locked
  return html`${top(v)}${ladder(v)}
    <article class="card asked ${text.length > 80 && 'is-long'}" data-key="${text}"><h2>${text}</h2></article>
    <ul class="options" data-key="options-${text}">${answers.map((a, i) => answer(v, t, a, i, may))}</ul>`
}

function marks(v: SteilkurveView, p: PlayerState) {
  const joker = v.joker?.id === p.id ? JOKER[v.joker.kind] : null
  const letter = p.pick === null ? null : LETTERS[p.pick]
  const right = p.pick === v.right
  return html`<div class="marks">
    ${joker && html`<span class="played">${joker.icon}${joker.name}</span>`}
    ${v.phase === 'reveal' && html`<span class="result ${right ? 'is-yes' : 'is-no'}" role="img" aria-label="${letter ? `${letter}, ${right ? 'richtig' : 'falsch'}` : 'Keine Antwort'}, ${count(p.delta ?? 0)}">${letter ?? '–'}${right ? icons.check : icons.cross}<b>${signed(p.delta ?? 0)}</b></span>`}
  </div>`
}

function tile(v: SteilkurveView, t: Table, p: PlayerState) {
  const who = t.players.find((x) => x.id === p.id)
  if (!who) return ''
  const correcting = t.adjusting && v.directorId === t.you
  return html`<li class="tile c${who.color} ${p.locked && v.phase === 'question' && 'is-voted'} ${!who.connected && 'is-away'}" data-key="${p.id}">
    ${face(who, t)}
    ${correcting
      ? html`<div class="stepper">
          <button data-act="score" data-id="${p.id}" data-delta="-1" aria-label="${who.name} ${count(v.value)} abziehen">−</button>
          <button data-act="score" data-id="${p.id}" data-delta="1" aria-label="${who.name} ${count(v.value)} geben">+</button>
        </div>
        ${p.locked && v.phase === 'question' && html`<button class="tool release" data-act="release" data-id="${p.id}" aria-label="Antwort von ${who.name} freigeben">Freigeben</button>`}`
      : html`<ul class="left" aria-label="Joker">${JOKERS.map((j) => html`<li class="${p.used.includes(j) && 'is-used'}" role="img" aria-label="${JOKER[j].name}, ${p.used.includes(j) ? 'verbraucht' : 'noch da'}" title="${JOKER[j].name}">${JOKER[j].icon}</li>`)}</ul>
        ${p.locked && v.phase === 'question' && html`<span class="mark is-done" role="img" aria-label="Hat geantwortet">${p.pick !== null && p.id !== t.you && (v.directorId === t.you || !t.adjusting) && html`<b>${LETTERS[p.pick]}</b>`}${icons.check}</span>`}
        ${marks(v, p)}`}
    <div class="nameplate">${nameTag(who.name)}<span class="score ${p.score < 0 && 'is-minus'}">${p.team !== null && teamShape(p.team)}${points(p.score)}</span></div>
  </li>`
}

/** Why this joker cannot be used right now. */
function blocked(v: SteilkurveView, me: PlayerState, j: Joker) {
  if (v.joker?.id === me.id && v.joker.kind === j) return 'In dieser Frage aktiv'
  if (me.used.includes(j)) return 'Schon verbraucht'
  if (v.phase === 'reveal') return 'Erst bei der nächsten Frage'
  if (v.joker) return 'Schon ein Joker im Spiel'
  return me.locked ? 'Antwort steht schon fest' : null
}

function myCorner(v: SteilkurveView, t: Table) {
  const me = myself(v, t)
  if (!me) return html`<p class="note">Diese Partie läuft schon. Du schaust zu.</p>`
  const spying = v.phase === 'question' && v.joker?.kind === 'spion' && v.joker.id === t.you
  return html`<div class="jokers" role="group" aria-label="Deine Joker, einer pro Frage für alle zusammen">${JOKERS.map((j) => {
    const why = blocked(v, me, j)
    const { name, text, icon } = JOKER[j]
    if (j === 'spion' && spying) return html`<button class="tool" data-key="spying" data-do="adjust" aria-pressed="${!t.adjusting}">${icon}<span><b>${name}</b><small>${t.adjusting ? 'Antworten zeigen' : 'Antworten verbergen'}</small></span></button>`
    return html`<button class="tool" data-key="${j}" data-act="joker" data-id="${j}" ${why && html`disabled`}>${icon}<span><b>${name}</b><small>${why ?? text}</small></span></button>`
  })}</div>`
}

function controls(v: SteilkurveView, t: Table) {
  const open = openOnes(v, t)
  const asking = v.phase === 'question'
  return html`${answerCard(`${LETTERS[v.right!]}: ${v.question!.answers[v.right!]}`, [])}
    ${asking
      ? act('reveal', 'reveal', v.asked && open ? `Noch ${open} offen, trotzdem auflösen?` : 'Auflösen', 'primary')
      : act('next', 'next', v.number === QUESTIONS ? 'Zum Ergebnis' : 'Nächste Frage', 'primary')}
    <div class="toolbox">
      ${act('swap', 'swap', 'Frage tauschen', 'tool', asking)}
      ${adjustButton('Korrigieren', t)}
      ${act('end', 'end', 'Beenden')}
    </div>`
}

/** Everyone sees who used a joker. It lies over the screen for a moment and lets clicks through. */
const flash = (v: SteilkurveView, t: Table) => {
  const p = v.phase === 'question' && t.players.find((x) => x.id === v.joker?.id)
  return p && html`<div class="flash" role="status" data-key="joker-${v.joker!.n}"><p class="c${p.color}">${JOKER[v.joker!.kind].icon}<span>${p.name} setzt ${JOKER[v.joker!.kind].the} ein</span></p></div>`
}

export function steilkurveScreen(v: SteilkurveView, t: Table) {
  const isDirector = v.directorId === t.you
  if (v.phase === 'setup' || v.phase === 'over') {
    const d = directed(v, t)
    const hint = v.fits ? null : v.setup ? teamHint(v.setup, TEAM_MIN, d) : `Es braucht mindestens ${PLAYERS_MIN} Personen, die mitspielen.`
    return html`<main class="play steilkurve has-bar" data-key="steilkurve">
      ${gameHeader('Steilkurve', statusOf(v), t, emblem)}
      <section class="stage">${v.phase === 'setup' ? setup(v, d) : ranks(v, t)}</section>
      ${desk(v.directorId, t, v.phase === 'over'
        ? html`${afterGame(d, 'Die Spielleitung')}${t.isHost && !isDirector && toLobby}`
        : html`${hostOnly(d, html`<p class="note">${hint ?? 'Alles bereit.'}</p>${act('begin', 'next', 'Los geht’s', 'primary', v.fits)}`, hint ?? 'Die Spielleitung startet gleich.')}${cancel(d)}`)}
    </main>`
  }
  const row = v.players.toSorted((a, b) => (a.team ?? 0) - (b.team ?? 0))
  return html`<main class="play steilkurve is-running" data-key="steilkurve-running">
    ${gameHeader('Steilkurve', statusOf(v), t, emblem)}
    <section class="stage">${middle(v, t)}</section>
    ${desk(v.directorId, t, isDirector ? controls(v, t) : myCorner(v, t))}
    <ul class="strip" aria-label="Spieler">${row.map((p) => tile(v, t, p))}</ul>
    ${flash(v, t)}
  </main>`
}

export function steilkurveSound(a: SteilkurveView, b: SteilkurveView, you: string): SoundName | null {
  if (b.joker && a.joker?.n !== b.joker.n) return 'joker'
  if (a.phase !== 'question' || b.phase !== 'reveal') return null
  const me = b.players.find((p) => p.id === you)
  return (me ? me.pick === b.right : b.players.some((p) => p.pick === b.right)) ? 'right' : 'wrong'
}
