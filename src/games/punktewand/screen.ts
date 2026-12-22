import { avatar } from '../../ui/avatar.ts'
import { html } from '../../ui/dom.ts'
import { act, adjustButton, answerCard, desk, face, gameHeader, nameOf, nameTag, questionCard, toLobby } from '../../ui/table.ts'
import { icons } from '../../ui/icons.ts'
import type { SoundName } from '../../ui/sounds.ts'
import type { Table } from '../../ui/table.ts'
import { CATEGORY_COUNT, columns, VALUES } from './rules.ts'
import topicBank from './topics.json' with { type: 'json' }
import type { Category, Place, PunktewandView } from './rules.ts'

const points = (n: number) => String(n).replace('-', '−')

/** For lines that have no room for the topic above the name. */
const fullName = ({ name, topic }: { name: string; topic?: string | null }) => (topic ? `${topic}: ${name}` : name)
const pickedIn = (v: PunktewandView) => v.setup!.places.filter((p) => p !== null)
const isShort = (v: PunktewandView) => columns.length - v.setup!.played.length < CATEGORY_COUNT
const tooFew = 'Zu wenig neue Fragen. Der Host kann gespielte Fragen in der Lobby zurücksetzen.'

function statusOf(v: PunktewandView, t: Table) {
  const mine = v.directorId === t.you
  const q = v.question
  if (v.phase === 'ranking') return 'Endstand'
  if (v.phase === 'setup') return pickedIn(v).length < CATEGORY_COUNT ? `Wählt zusammen ${CATEGORY_COUNT} Kategorien.` : mine ? 'Alle Plätze sind voll. Du kannst starten.' : `${nameOf(t, v.directorId)} startet gleich.`
  if (!q) return v.turnId === t.you ? 'Du bist dran. Sag, welches Feld du willst.' : v.turnId ? `${nameOf(t, v.turnId)} ist dran und sucht ein Feld aus.` : 'Gerade ist niemand dran.'
  if (q.solvedBy) return `${nameOf(t, q.solvedBy) || 'Jemand'} holt ${q.value} Punkte.`
  if (q.answer) return 'Die Antwort ist aufgedeckt.'
  if (q.buzzed) return q.buzzed === t.you ? 'Du bist dran. Sag deine Antwort.' : `${nameOf(t, q.buzzed)} antwortet.`
  if (v.scores.every((s) => q.lockedOut.includes(s.id))) return 'Niemand darf mehr buzzern.'
  return 'Die Buzzer sind offen.'
}

/** The list as rows under headings, in the order of the topic wall. */
const groups = [...Map.groupBy(topicBank.topics, (t) => t.group)].map(([name, topics]) => ({ name, topics }))
const mixed = columns.filter((c) => !c.topic)

function place(p: Place | null, i: number, t: Table, mine: boolean) {
  const c = p && columns.find((x) => x.id === p.id)
  if (!c) return html`<li data-key="place-${i}"><span class="slot" role="img" aria-label="Platz ${i + 1}, noch frei"></span></li>`
  const by = t.players.find((x) => x.id === p.by)
  const may = mine || !p.by || p.by === t.you
  return html`<li data-key="place-${i}"><button class="card place ${by && `c${by.color}`}" data-key="${c.id}" data-act="unpick" data-id="${c.id}" aria-label="${fullName(c)}, ${by ? `von ${by.name}` : 'zufällig gezogen'}${may ? ', entfernen' : ''}" ${!may && html`disabled`}>
    ${c.topic && html`<small>${c.topic}</small>`}
    <strong>${c.name}</strong>
    <span class="by">${by ? html`<i></i>${by.name}` : 'Zufällig'}</span>
    ${may && icons.cross}
  </button></li>`
}

const picker = ({ places, played }: NonNullable<PunktewandView['setup']>, t: Table, mine: boolean) => {
  const full = !places.includes(null)
  // A picked one stays focusable, so the keyboard does not lose its place. Only the six places remove.
  const choice = (c: Category, topic?: string) => {
    const on = places.some((p) => p?.id === c.id)
    const gone = played.includes(c.id)
    return html`<button class="card topicpick" data-id="${c.id}" aria-label="${fullName({ name: c.name, topic })}${gone && ', schon gespielt'}" aria-pressed="${on}" ${on ? html`aria-disabled="true"` : html`data-act="pick"`} ${!on && (gone || full) && html`disabled`}>
      <strong>${c.name}</strong>${gone && html`<small>Schon gespielt</small>`}
    </button>`
  }
  return html`<div class="picker" data-key="picker">
    <ol class="places" aria-label="Gewählte Kategorien">${places.map((p, i) => place(p, i, t, mine))}</ol>
    <div class="columns" data-key="columns" role="group" aria-label="Alle Kategorien" tabindex="0">
      <section aria-label="Allgemein"><h2>Allgemein</h2><div class="mixed">${mixed.map((c) => choice(c))}</div></section>
      ${groups.map((g) => html`<section aria-label="${g.name}"><h2>${g.name}</h2>
        ${g.topics.map((x) => html`<div class="topicrow"><h3>${x.name}</h3>${x.categories.map((c) => choice(c, x.name))}</div>`)}
      </section>`)}
    </div>
  </div>`
}

const board = (v: PunktewandView, mine: boolean) => html`<div class="board" data-key="board">
  ${v.categories.map((c) => html`<h2>${c.topic && html`<small>${c.topic}</small>`}<span>${c.name}</span></h2>`)}
  ${VALUES.map((value, row) =>
    v.categories.map((c, i) =>
      c.open[row]
        ? html`<button class="card field" data-act="open" data-category="${i}" data-value="${value}" aria-label="${fullName(c)} für ${value}" ${!mine && html`disabled`}>${value}</button>`
        : html`<span class="slot" role="img" aria-label="${fullName(c)} für ${value}, gespielt"></span>`,
    ),
  )}
</div>`

const portrait = (t: Table, id: string) => {
  const p = t.players.find((x) => x.id === id)
  return html`<i class="portrait c${p?.color}">${p && avatar(p)}</i>`
}

function ranking(v: PunktewandView, t: Table) {
  const sorted = v.scores.toSorted((a, b) => b.score - a.score)
  const rank = (score: number) => sorted.findIndex((s) => s.score === score) + 1
  const winners = sorted.filter((s) => rank(s.score) === 1).map((s) => nameOf(t, s.id))
  return html`<div class="card ranking" data-key="ranking">
    <h2>${winners.length > 1 ? `Gleichstand: ${winners.join(', ')}` : `${winners[0] ?? 'Niemand'} gewinnt`}</h2>
    <ol style="--rows:${Math.ceil(sorted.length / (sorted.length > 5 ? 2 : 1))}">
      ${sorted.map((s) => html`<li class="${rank(s.score) === 1 && 'is-first'}"><b>${rank(s.score)}.</b>${portrait(t, s.id)}<span>${nameOf(t, s.id)}</span><output class="${s.score < 0 && 'is-minus'}">${points(s.score)}</output></li>`)}
    </ol>
  </div>`
}

function player(v: PunktewandView, t: Table, { id, score }: PunktewandView['scores'][number]) {
  const p = t.players.find((x) => x.id === id)
  if (!p) return ''
  const q = v.question
  const locked = q?.lockedOut.includes(id)
  return html`<li class="tile c${p.color} ${(q ? (q.buzzed ?? q.solvedBy) : v.turnId) === id && 'is-active'} ${locked && 'is-locked'} ${!p.connected && 'is-away'}" data-key="${id}">
    ${face(p, t)}
    ${locked && html`<span class="mark">${icons.cross}Gesperrt</span>`}
    ${t.adjusting && html`<div class="stepper">
      <button data-act="score" data-id="${id}" data-delta="-100" aria-label="${p.name} 100 Punkte abziehen">−</button>
      <button data-act="score" data-id="${id}" data-delta="100" aria-label="${p.name} 100 Punkte geben">+</button>
    </div>`}
    <div class="nameplate">${nameTag(p.name)}<output class="score ${score < 0 && 'is-minus'}">${points(score)}</output></div>
  </li>`
}

function controls(v: PunktewandView, t: Table) {
  const q = v.question
  if (v.phase === 'setup') {
    const picked = pickedIn(v)
    const n = picked.length
    return html`<p class="note">${isShort(v) ? tooFew : `${n} von ${CATEGORY_COUNT} gewählt${n < CATEGORY_COUNT ? '. Alle dürfen mitwählen.' : ''}`}</p>
      ${act('begin', 'next', 'Los geht’s', 'primary', n === CATEGORY_COUNT)}
      <div class="toolbox">${act('shuffle', 'shuffle', 'Mischen', 'tool', !isShort(v) && picked.filter((p) => p.by).length < CATEGORY_COUNT)}<button class="tool" data-do="stop">Abbrechen</button></div>`
  }
  if (v.phase === 'ranking') {
    const left = v.categories.some((c) => c.open.some(Boolean))
    return html`<p class="note">Danke fürs Leiten.</p>${toLobby}
      <div class="toolbox">${left && act('resume', 'undo', 'Weiterspielen')}${act('undo', 'undo', 'Rückgängig', 'tool', v.canUndo)}${adjustButton('Punkte', t)}</div>`
  }
  const done = !!q && (q.answer !== null || q.solvedBy !== null)
  // The turn player lost the connection: the director lets the others answer.
  const waiting = q?.buzzers === 'closed' && !!q.buzzed && !t.players.find((p) => p.id === q.buzzed)?.connected
  return html`${answerCard(v.secret?.answer ?? null, v.secret?.accepted ?? [])}
    <div class="pair">
      ${act('right', 'check', 'Richtig', 'rule yes', !!q?.buzzed)}
      ${act('wrong', 'cross', 'Falsch', 'rule no', !!q?.buzzed)}
    </div>
    ${waiting ? act('buzzers', 'next', 'Buzzer öffnen', 'primary') : act('close', 'next', 'Zur Wand', 'primary', done)}
    <div class="toolbox">
      ${act('reveal', 'reveal', 'Auflösen', 'tool', !!q && !q.answer)}
      ${act('skip', 'skip', 'Überspringen', 'tool', !!q && !done)}
      ${act('undo', 'undo', 'Rückgängig', 'tool', v.canUndo)}
      ${adjustButton('Punkte', t)}
      ${act('end', 'end', 'Beenden')}
    </div>`
}

export const canBuzz = (v: PunktewandView, you: string) =>
  v.question?.buzzers === 'open' && !v.question.buzzed && v.directorId !== you && !v.question.lockedOut.includes(you)

function corner(v: PunktewandView, t: Table) {
  if (v.phase === 'setup') return html`<p class="note">${isShort(v) ? tooFew : `${pickedIn(v).length} von ${CATEGORY_COUNT} gewählt${pickedIn(v).length < CATEGORY_COUNT ? '. Such mit aus!' : ''}`}</p>`
  if (v.phase === 'ranking') return html`<p class="note">${t.isHost ? 'Zurück zur Lobby geht es hier.' : 'Gleich geht es zurück in die Lobby.'}</p>${t.isHost && toLobby}`
  const q = v.question
  const can = canBuzz(v, t.you)
  const hint = !q
    ? v.turnId === t.you ? 'Du bist dran. Such dir ein Feld aus.' : 'Noch zu'
    : q.lockedOut.includes(t.you) ? 'Für diese Frage gesperrt'
    : can ? 'Klicken oder Leertaste'
    : q.buzzed === t.you ? (q.buzzers === 'closed' ? 'Du bist dran. Sag deine Antwort.' : 'Du warst zuerst dran')
    : q.buzzed && q.buzzers === 'closed' ? `Öffnet, wenn ${nameOf(t, q.buzzed)} falsch antwortet`
    : 'Noch zu'
  return html`<div class="buzzer">
    <button data-act="buzz" ${!can && html`disabled`}>Buzzer</button>
    <p>${hint}</p>
  </div>`
}

export function punktewandScreen(v: PunktewandView, t: Table) {
  const mine = v.directorId === t.you
  const q = v.question
  return html`<main class="play punktewand" data-key="punktewand">
    ${gameHeader(v.topic ?? 'Punktewand', statusOf(v, t), t)}
    <section class="stage">
      ${v.phase === 'setup'
        ? picker(v.setup!, t, mine)
        : v.phase === 'ranking'
          ? ranking(v, t)
          : q ? questionCard(`${fullName(v.categories[q.category]!)} für ${q.value}`, q.text, q.answer) : board(v, mine)}
    </section>
    ${desk(v.directorId, t, mine ? controls(v, t) : corner(v, t))}
    <ul class="strip" aria-label="Punktestand">${v.scores.map((s) => player(v, t, s))}</ul>
  </main>`
}

export function punktewandSound({ question: a }: PunktewandView, { question: b }: PunktewandView): SoundName | null {
  if (!a || !b || a.text !== b.text) return null
  if (!a.buzzed && b.buzzed && b.lockedOut.length >= a.lockedOut.length && !a.solvedBy) return 'buzz'
  if (!a.solvedBy && b.solvedBy) return 'right'
  return b.lockedOut.length > a.lockedOut.length ? 'wrong' : null
}
