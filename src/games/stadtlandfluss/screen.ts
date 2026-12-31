import { html } from '../../ui/dom.ts'
import { icons } from '../../ui/icons.ts'
import { afterGame, endButton, setting } from '../../ui/setup.ts'
import type { SoundName } from '../../ui/sounds.ts'
import { act, choiceCard, face, gameHeader, nameOf, nameTag, placeCard, portrait, ranking, timerRing } from '../../ui/table.ts'
import type { Table } from '../../ui/table.ts'
import { ANSWER_MAX, categories, groups, LIMITS, PLACES, ROUNDS } from './rules.ts'
import type { Answer, StadtLandFlussView } from './rules.ts'

const emblem = new URL('./emblem.webp', import.meta.url).href

const nameOfCategory = (v: StadtLandFlussView, i: number) => categories.find((c) => c.id === v.places[i]?.id)?.name ?? ''
const note = (text: unknown) => html`<p class="note">${text}</p>`

function statusOf(v: StadtLandFlussView) {
  const round = `Runde ${v.round} von ${v.rounds}`
  switch (v.phase) {
    case 'setup': return 'Kategorien wählen'
    case 'over': return 'Endstand'
    case 'standings': return `Zwischenstand, ${round}`
    case 'review': return `${round}, Kategorie ${v.review!.category + 1} von ${v.places.length}`
    default: return round
  }
}

function setup(v: StadtLandFlussView, t: Table) {
  const wanted = t.search.trim().toLowerCase()
  const full = !v.places.includes(null)
  const found = groups.map((g) => ({ ...g, categories: g.categories.filter((c) => c.name.toLowerCase().includes(wanted)) })).filter((g) => g.categories.length)
  const n = v.places.length
  return html`<div class="picker" data-key="picker">
    <div class="settings">
      ${setting('Runden', 'rounds', ROUNDS.map((value) => ({ value, text: String(value) })), v.rounds, t)}
      ${setting('Sekunden', 'limit', LIMITS.map((value) => ({ value, text: String(value) })), v.limit, t)}
      <div class="setting" role="group" aria-label="Kategorien pro Runde"><span>Kategorien</span>
        ${t.isHost && html`<button class="tool" data-act="places" data-value="${n - 1}" aria-label="Ein Platz weniger" ${n <= PLACES.min && html`disabled`}>−</button>`}
        <strong>${n}</strong>
        ${t.isHost && html`<button class="tool" data-act="places" data-value="${n + 1}" aria-label="Ein Platz mehr" ${n >= PLACES.max && html`disabled`}>+</button>`}
      </div>
      <label class="find">${icons.search}<input type="search" name="search" data-key="search" value="${t.search}" placeholder="Kategorie suchen" aria-label="Kategorie suchen" maxlength="28" autocomplete="off" spellcheck="false" /></label>
    </div>
    <ol class="places" style="--cols:${n > 6 ? Math.ceil(n / 2) : n}" aria-label="Gewählte Kategorien">${v.places.map((p, i) => placeCard(i, p && categories.find((c) => c.id === p.id), p?.by ?? null, t, t.isHost))}</ol>
    <div class="columns" data-key="columns" role="group" aria-label="Alle Kategorien" tabindex="0">
      ${found.map((g) => html`<section aria-label="${g.name}" data-key="${g.name}"><h2>${g.name}</h2><div class="mixed">
        ${g.categories.map((c) => choiceCard(c, c.name, v.places.some((p) => p?.id === c.id), false, full))}
      </div></section>`)}
      ${!found.length && html`<p class="nothing">Nichts gefunden. Probier ein kürzeres Wort.</p>`}
    </div>
  </div>`
}

/** The other letters in a fixed order, so every new state draws the same reel. */
const reel = (letter: string) => [...'KDSAMFWTBRGLEHPNUIOZCJV'.replace(letter, ''), letter]

const draw = (v: StadtLandFlussView) => html`<div class="reel" data-key="reel-${v.round}">
  <p>Der Buchstabe ist …</p>
  <div aria-hidden="true"><i>${reel(v.letter!).map((l) => html`<b>${l}</b>`)}</i></div>
</div>`

function write(v: StadtLandFlussView, t: Table) {
  if (!v.mine) return html`<div class="watching" data-key="watching"><b class="letter">${v.letter}</b><h1>Diese Runde läuft schon</h1><p>In der nächsten bist du dabei.</p></div>`
  const locked = v.stopper === t.you
  return html`<form class="sheet" data-say="stop" data-draft="draft" data-key="sheet-${v.round}">
    <div class="fields" style="--rows:${Math.ceil(v.places.length / 2)}">${v.places.map((_, i) => html`<label data-key="field-${i}">
      <span>${nameOfCategory(v, i)}</span>
      <input name="answer-${i}" value="${v.mine![i]}" maxlength="${ANSWER_MAX}" required pattern=".*\\S.*" autocomplete="off" spellcheck="false" ${locked && html`disabled`} />
    </label>`)}</div>
    <button class="stop" ${v.stopper && html`disabled`}><span>${v.stopper ? (locked ? 'Du hast gestoppt' : `${nameOf(t, v.stopper)} hat gestoppt`) : 'Stopp'}</span></button>
  </form>`
}

const STATES: Record<Answer['state'], string> = { gut: '', leer: 'Leer', buchstabe: 'Falscher Buchstabe', zweifel: 'Zählt nicht' }

function answerCard(v: StadtLandFlussView, t: Table, a: Answer) {
  const p = t.players.find((x) => x.id === a.id)
  if (!p) return ''
  const open = a.state === 'gut' || a.state === 'zweifel'
  const plays = v.players.some((x) => x.id === t.you && x.filled !== null)
  const linking = v.linking !== null
  return html`<li class="card reply c${p.color} is-${a.state} ${v.linking === a.id && 'is-linking'} ${!p.connected && 'is-away'}" data-key="${a.id}">
    <div class="tile">${face(p, t)}<div class="nameplate">${nameTag(p.name)}</div></div>
    <p class="${(a.text.length > 14 || a.text.split(/[\s-]/).some((w) => w.length > 10)) && 'is-long'}">${a.text || '–'}</p>
    <div class="state"><output>${a.points}</output>${STATES[a.state] && html`<span>${STATES[a.state]}</span>`}${a.linked && a.state === 'gut' && html`<span>${icons.equal}Gleich</span>`}
      ${a.doubts > 0 && html`<span class="doubts">${a.doubts} von ${a.needed} Zweifeln</span>`}</div>
    <div class="acts">
      ${open && a.id !== t.you && plays && html`<button class="tool" data-act="doubt" data-id="${a.id}" aria-pressed="${a.mine}">${icons.cross}<span>Zweifeln</span></button>`}
      ${open && t.isHost && html`<button class="tool" data-act="same" data-id="${a.id}" aria-pressed="${v.linking === a.id}">${icons.equal}<span>${v.linking === a.id ? 'Mit …' : linking ? 'Mit dieser' : a.linked ? 'Trennen' : 'Gleich'}</span></button>`}
    </div>
  </li>`
}

const review = (v: StadtLandFlussView, t: Table) => {
  const { category, answers } = v.review!
  const cols = answers.length <= 4 ? answers.length : answers.length <= 8 ? 4 : 5
  return html`<div class="review" data-key="review-${v.round}-${category}">
    <h1><b class="letter">${v.letter}</b>${nameOfCategory(v, category)}</h1>
    <ul style="--cols:${Math.max(2, cols)};--rows:${Math.ceil(answers.length / Math.max(1, cols))}" aria-label="Alle Antworten">${answers.map((a) => answerCard(v, t, a))}</ul>
  </div>`
}

const table = (v: StadtLandFlussView, t: Table, heading?: string) => ranking(v.players.map(({ id, score }) => ({ id, score, name: nameOf(t, id), picture: portrait(t, id) })), heading)

function controls(v: StadtLandFlussView, t: Table) {
  switch (v.phase) {
    case 'setup': {
      const picked = v.places.filter((p) => p !== null).length
      const n = v.places.length
      const few = t.players.filter((p) => p.connected).length < 2
      const text = few ? 'Ihr braucht mindestens zwei Personen.' : `${picked} von ${n} gewählt${picked < n ? '. Alle dürfen mitwählen.' : ''}`
      return html`${note(text)}${t.isHost && html`${act('begin', 'next', 'Los geht’s', 'primary', v.fits)}
        <div class="toolbox">${act('shuffle', 'shuffle', 'Mischen')}${act('classic', 'restart', 'Klassisch')}<button class="tool" data-do="stop">${icons.leave}<span>Zur Lobby</span></button></div>`}`
    }
    case 'over': return afterGame(t)
    case 'draw': return html`${note('Finger auf die Tasten!')}${t.isHost && html`<div class="toolbox">${endButton(t)}</div>`}`
    case 'write': return html`<div class="signal"><b class="letter">${v.letter}</b>${v.timer && timerRing(v.timer, t)}</div>
      ${note(v.stopper ? (v.stopper === t.you ? 'Gleich vergleicht ihr.' : 'Letzte Sekunden!') : v.mine ? 'Alles voll? Dann drück Stopp.' : 'Du schaust zu.')}
      ${t.isHost && html`<div class="toolbox">${endButton(t)}</div>`}`
    default: {
      const last = v.phase === 'review' && v.review!.category + 1 === v.places.length
      return html`${note(v.phase === 'standings' ? 'Bereit für den nächsten Buchstaben?' : v.linking ? 'Klick jetzt auf die Antwort, die dasselbe meint.' : 'Zweifelt mehr als die Hälfte der anderen, zählt eine Antwort nicht.')}
        ${t.isHost && html`${act('next', 'next', v.phase === 'standings' ? 'Nächste Runde' : last ? 'Zum Stand' : 'Nächste Kategorie', 'primary')}<div class="toolbox">${endButton(t)}</div>`}`
    }
  }
}

function writer(v: StadtLandFlussView, t: Table, { id, score, filled }: StadtLandFlussView['players'][number]) {
  const p = t.players.find((x) => x.id === id)
  return p && html`<li class="tile c${p.color} ${v.stopper === id && 'is-active'} ${!p.connected && 'is-away'}" data-key="${id}">
    ${face(p, t)}
    <span class="mark">${filled === null ? 'Wartet' : `${filled} von ${v.places.length}`}</span>
    <div class="nameplate">${nameTag(p.name)}<output class="score">${score}</output></div>
  </li>`
}

export function stadtLandFlussScreen(v: StadtLandFlussView, t: Table) {
  return html`<main class="play stadtlandfluss ${v.phase !== 'write' && 'has-bar'}" data-key="stadtlandfluss">
    ${gameHeader('Stadt Land Fluss', statusOf(v), t, emblem)}
    <section class="stage">${
      v.phase === 'setup' ? setup(v, t)
      : v.phase === 'draw' ? draw(v)
      : v.phase === 'write' ? write(v, t)
      : v.phase === 'review' ? review(v, t)
      : table(v, t, v.phase === 'standings' ? `Nach Runde ${v.round}` : undefined)}</section>
    <aside class="desk is-mine" aria-label="Steuerung">${controls(v, t)}</aside>
    ${v.phase === 'write' && html`<ul class="strip" aria-label="Alle Spieler">${v.players.map((p) => writer(v, t, p))}</ul>`}
  </main>`
}

export function stadtLandFlussSound(a: StadtLandFlussView, b: StadtLandFlussView): SoundName | null {
  if (a.phase === 'draw' && b.phase === 'write') return 'right'
  if (!a.stopper && b.stopper) return 'buzz'
  return a.phase === 'write' && b.phase === 'review' ? 'time' : null
}
