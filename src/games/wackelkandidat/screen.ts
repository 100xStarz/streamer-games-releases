import { avatar } from '../../ui/avatar.ts'
import { html } from '../../ui/dom.ts'
import { icons } from '../../ui/icons.ts'
import type { SoundName } from '../../ui/sounds.ts'
import { act, adjustButton, answerCard, desk, face, gameHeader, nameOf, names, nameTag, questionCard, seats, secondsLeft, timerRing, toLobby } from '../../ui/table.ts'
import type { Table } from '../../ui/table.ts'
import { START_HEARTS } from './rules.ts'
import type { Candidate, WackelkandidatView } from './rules.ts'

const LEVELS: Record<string, string> = { easy: 'leicht', medium: 'mittel', hard: 'schwer' }

const living = (v: WackelkandidatView) => v.candidates.filter((c) => c.hearts > 0)

function statusOf(v: WackelkandidatView) {
  if (v.phase === 'over') return 'Spielende'
  if (v.phase === 'vote') return `Runde ${v.round}, ${v.tied ? 'Stichwahl' : 'Geheime Abstimmung'}`
  if (v.phase === 'reveal') return `Runde ${v.round}, Ergebnis`
  return v.sudden ? `Runde ${v.round}, Stechen` : `Runde ${v.round}, Fragerunde`
}

const emblem = new URL('./emblem.webp', import.meta.url).href
const heart = new URL('./heart.webp', import.meta.url).href
const lostHeart = new URL('./heart-lost.webp', import.meta.url).href
// A lost heart is an element of its own, so it cracks once when it appears.
const hearts = (n: number) => html`<span class="hearts" role="img" aria-label="${n} von ${START_HEARTS} Herzen">
  ${Array.from({ length: START_HEARTS }, (_, i) => (i < n ? html`<img data-key="heart-${i}" src="${heart}" alt="" />` : html`<b data-key="lost-${i}"><img src="${lostHeart}" alt="" /></b>`))}
</span>`

type Pick = { act: string; label: string } | null

/** Hover or focus opens the panel with the wrong answers. A click does what a click on the card does. */
function markers({ id, results }: Candidate, name: string, slots: number, pick: Pick) {
  const wrong = results.filter((r) => r !== true)
  // A question received by joker counts on top, so there can be more markers than slots.
  const all = Array.from({ length: Math.max(slots, results.length) }, (_, i) => results[i])
  const words = all.map((r) => (r === undefined ? 'offen' : r === true ? 'richtig' : 'falsch')).join(', ')
  // Both elements are always there, so the page update never replaces an open panel or the picture behind it.
  return html`<button class="markers" interestfor="wrong-${id}" aria-label="${name}: ${words}${pick && `. ${pick.label}`}" ${!wrong.length ? html`disabled` : pick && html`data-act="${pick.act}" data-id="${id}"`}>
    ${all.map((r) => (r === undefined ? html`<i></i>` : r === true ? html`<i class="yes">${icons.check}</i>` : html`<i class="no">${icons.cross}</i>`))}
  </button>
  <section class="wrongs" id="wrong-${id}" popover="hint" aria-label="Falsche Antworten von ${name}">
    <h3>${icons.cross}Falsch beantwortet</h3>
    <ul>${wrong.map((w) => html`<li><i class="no">${icons.cross}</i><div><p>${w.text}</p>${w.answer !== null && html`<p class="correct">Richtig wäre: <b>${w.answer}</b></p>`}</div></li>`)}</ul>
  </section>`
}

const canPass = (v: WackelkandidatView, you: string) =>
  v.activeId === you && !!v.question && v.question.answer === null && v.question.ruled === null && !v.question.passedBy && !v.sudden
  && !!v.candidates.find((c) => c.id === you)?.joker

/** What a click on this whole card would do for the person looking at it. */
function choice(v: WackelkandidatView, t: Table, c: Candidate): Pick {
  if (!c.hearts) return null
  if (v.mustDecide && v.directorId === t.you && v.tied!.includes(c.id)) return { act: 'decide', label: 'Verliert ein Herz' }
  if (c.id === t.you || !living(v).some((x) => x.id === t.you)) return null
  if (v.phase === 'vote' && (!v.tied || v.tied.includes(c.id)) && secondsLeft(v.timer!, t.age) > 0)
    return { act: 'vote', label: v.myVote === c.id ? 'Deine Stimme' : 'Stimme geben' }
  return t.adjusting && canPass(v, t.you) ? { act: 'joker', label: 'Frage geben' } : null
}

function mark(v: WackelkandidatView, t: Table, c: Candidate) {
  if (t.adjusting && v.directorId === t.you) return ''
  if (c.votes !== null) return html`<span class="votes" aria-label="${c.votes} ${c.votes === 1 ? 'Stimme' : 'Stimmen'}">${c.votes}</span>`
  if (!c.hearts) return html`<span class="mark">Raus</span>`
  return c.voted && html`<span class="mark is-done" role="img" aria-label="Abgestimmt">${icons.check}</span>`
}

function candidate(v: WackelkandidatView, t: Table, c: Candidate) {
  const p = t.players.find((x) => x.id === c.id)
  if (!p) return ''
  const pick = choice(v, t, c)
  const active = c.id === v.activeId || v.tied?.includes(c.id) || (v.phase === 'over' && c.hearts > 0 && living(v).length === 1)
  return html`<li class="tile c${p.color} ${active && 'is-active'} ${!c.hearts && 'is-out'} ${!p.connected && 'is-away'} ${v.myVote === c.id && 'is-chosen'} ${c.voted && 'is-voted'} ${v.heartLoss?.id === c.id && 'is-hit'}" data-key="${c.id}">
    ${markers(c, p.name, v.sudden ? 1 : 3, pick)}
    ${face(p, t)}
    ${mark(v, t, c)}
    ${t.adjusting && v.directorId === t.you && html`<div class="stepper">
      <button data-act="hearts" data-id="${c.id}" data-delta="-1" aria-label="${p.name} ein Herz nehmen">−</button>
      <button data-act="jokers" data-id="${c.id}" aria-pressed="${c.joker}" aria-label="Joker von ${p.name}">${icons.joker}</button>
      <button data-act="hearts" data-id="${c.id}" data-delta="1" aria-label="${p.name} ein Herz geben">+</button>
    </div>`}
    <div class="nameplate">${nameTag(p.name)}</div>
    ${hearts(c.hearts)}
    <span class="joker ${!c.joker && 'is-used'}" role="img" aria-label="${c.joker ? 'Joker verfügbar' : 'Joker verbraucht'}">${icons.joker}</span>
    ${pick && html`<button class="vote" data-act="${pick.act}" data-id="${c.id}" aria-pressed="${v.myVote === c.id}" aria-label="${p.name}: ${pick.label}"><span>${pick.label}</span></button>`}
  </li>`
}

const card = (key: string, topic: string, text: string) => html`<article class="card question ${text.length > 70 && 'is-long'}" data-key="${key}">
  <p class="topic">${topic}</p>
  <h2>${text}</h2>
</article>`

function center(v: WackelkandidatView, t: Table) {
  const alive = living(v)
  const q = v.question
  if (v.phase === 'over') {
    const winner = alive.length === 1 && t.players.find((p) => p.id === alive[0]!.id)
    return winner
      ? html`<article class="card question winner c${winner.color}" data-key="over">${avatar(winner)}<p class="topic">Endstand</p><h2>${winner.name} gewinnt</h2></article>`
      : card('over', 'Endstand', 'Das Spiel ist beendet')
  }
  if (v.phase === 'vote')
    return card(
      `vote-${v.round}-${!!v.tied}`,
      `${alive.filter((c) => c.voted).length} von ${alive.length} haben abgestimmt`,
      v.tied ? `Stichwahl: ${names(t, v.tied, 'oder')}?` : 'Wer soll ein Herz verlieren?',
    )
  if (v.phase === 'reveal') {
    if (v.tied) return card('tie', v.mustDecide ? 'Wieder Gleichstand, die Spielleitung entscheidet' : 'Ergebnis der Abstimmung', `Gleichstand: ${names(t, v.tied, 'und')}`)
    const voted = v.candidates.some((c) => c.votes !== null)
    const lost = v.heartLoss
    return card('reveal', voted ? 'Ergebnis der Abstimmung' : 'Weniger richtige Antworten', lost ? `${nameOf(t, lost.id)} ${lost.hearts ? 'verliert ein Herz' : 'ist raus'}` : 'Die Runde ist vorbei')
  }
  if (q) return questionCard(q.passedBy ? `${q.topic}, ${nameOf(t, q.passedBy) ? `Joker von ${nameOf(t, q.passedBy)}` : 'Joker'}` : `${q.topic}, ${LEVELS[q.level]}`, q.text, q.answer)
  if (v.activeId) return card(`next-${v.activeId}`, v.sudden ? 'Gleichstand, jetzt zählt jede Frage' : 'Als Nächstes', nameOf(t, v.activeId))
  return card('done', `Runde ${v.round}`, 'Alle Fragen sind gespielt')
}

function mainButton(v: WackelkandidatView) {
  const rivals = living(v).length
  if (v.phase === 'vote') return act('closeVote', 'check', 'Auszählen', 'primary')
  if (v.mustDecide) return html`<p class="note">Klick auf das Bild der Person, die ein Herz verliert.</p>`
  if (v.tied) return act('runoff', 'next', 'Stichwahl', 'primary')
  if (rivals <= 1) return act('next', 'next', 'Zum Ergebnis', 'primary')
  if (v.phase === 'reveal') return act('next', 'next', 'Nächste Runde', 'primary')
  const ready = !v.question || v.question.ruled !== null
  return act('next', 'next', v.turnsLeft > 0 ? 'Nächste Frage' : rivals > 2 ? 'Zur Abstimmung' : 'Runde auswerten', 'primary', ready)
}

function controls(v: WackelkandidatView, t: Table) {
  if (v.phase === 'over')
    return html`<p class="note">Danke fürs Leiten.</p>${toLobby}<div class="toolbox">${act('undo', 'undo', 'Rückgängig', 'tool', v.canUndo)}</div>`
  const asking = v.question?.ruled === null
  return html`${v.phase === 'question' && html`${answerCard(v.secret?.answer ?? null, v.secret?.accepted ?? [])}
    <div class="pair">${act('right', 'check', 'Richtig', 'rule yes', asking)}${act('wrong', 'cross', 'Falsch', 'rule no', asking)}</div>`}
    ${mainButton(v)}
    <div class="toolbox">
      ${v.phase === 'vote' && act('extend', 'plus', '30 Sek.')}
      ${v.timer && act('pause', 'pause', v.timer.running ? 'Pause' : 'Weiter')}
      ${v.phase === 'question' && html`${act('restart', 'restart', 'Neu starten', 'tool', asking)}${act('swap', 'swap', 'Tauschen', 'tool', asking)}`}
      ${act('undo', 'undo', 'Rückgängig', 'tool', v.canUndo)}
      ${adjustButton('Anpassen', t)}
      ${act('end', 'end', 'Beenden')}
    </div>`
}

function myCorner(v: WackelkandidatView, t: Table) {
  const me = v.candidates.find((c) => c.id === t.you)
  const note = (text: string) => html`<p class="note">${text}</p>`
  if (v.phase === 'over') return html`${note(t.isHost ? 'Zurück zur Lobby geht es hier.' : 'Gleich geht es zurück in die Lobby.')}${t.isHost && toLobby}`
  if (!me) return note('Diese Partie läuft schon. Du schaust zu.')
  if (!me.hearts) return note('Du bist raus und schaust zu.')
  if (v.phase === 'vote') {
    if (secondsLeft(v.timer!, t.age) === 0) return note('Die Zeit ist um. Gleich wird ausgezählt.')
    return note(v.myVote ? 'Deine Stimme ist drin. Nur du siehst sie.' : 'Klick auf ein Bild. Niemand sieht, wen du wählst.')
  }
  if (v.phase === 'reveal') return note('Gleich geht es weiter.')
  if (v.activeId !== t.you) return note(v.activeId ? `${nameOf(t, v.activeId)} ist dran.` : 'Gleich geht es weiter.')
  if (!v.question) return note('Du bist als Nächstes dran.')
  if (v.question.ruled !== null) return note(v.question.ruled ? 'Richtig!' : 'Leider falsch.')
  const can = canPass(v, t.you)
  return html`<div class="pass">
    <p>${can && t.adjusting ? 'Klick auf das Bild der Person, die deine Frage bekommt.' : 'Du bist dran. Sag deine Antwort laut.'}</p>
    <button class="primary" data-do="adjust" ${!can && html`disabled`}>${icons.joker}<span>${!can ? (me.joker ? 'Joker geht hier nicht' : 'Joker verbraucht') : t.adjusting ? 'Doch nicht' : 'Frage weitergeben'}</span></button>
  </div>`
}

function moment(v: WackelkandidatView, t: Table) {
  const lost = v.heartLoss
  const p = lost && t.players.find((x) => x.id === lost.id)
  return p && html`<div class="moment is-brief" role="alert" data-key="loss-${v.round}-${lost.id}-${lost.hearts}">
    <div class="loss c${p.color}">${avatar(p)}<h2>${p.name}</h2>
      <span class="hearts">${Array.from({ length: START_HEARTS }, (_, i) => (i < lost.hearts ? html`<img src="${heart}" alt="" />` : html`<b class="${i === lost.hearts && 'is-breaking'}"><img src="${lostHeart}" alt="" />${i === lost.hearts && [0, 1].map(() => html`<img class="shard" src="${heart}" alt="" />`)}</b>`))}</span>
      <p>${lost.hearts === 0 ? 'ist raus' : 'verliert ein Herz'}</p>
    </div>
  </div>`
}

export function wackelkandidatScreen(v: WackelkandidatView, t: Table) {
  return html`<main class="play wackelkandidat ${v.phase === 'over' && 'has-bar is-over'}" data-key="wackelkandidat">
    ${gameHeader('Wackelkandidat', statusOf(v), t, emblem)}
    <section class="stage">${center(v, t)}${v.timer && timerRing(v.timer, t)}</section>
    ${seats('ring', 'Kandidaten', v.candidates.map((c) => candidate(v, t, c)), v.directorId !== t.you && v.phase !== 'over')}
    ${desk(v.directorId, t, v.directorId === t.you ? controls(v, t) : myCorner(v, t))}
    ${moment(v, t)}
  </main>`
}

export function wackelkandidatSound(a: WackelkandidatView, b: WackelkandidatView): SoundName | null {
  if (b.phase === 'reveal' && a.phase !== 'over' && b.heartLoss && !a.heartLoss) return 'heart'
  if (a.question?.text !== b.question?.text || a.question?.ruled !== null || b.question?.ruled === null) return null
  return b.question!.ruled ? 'right' : 'wrong'
}
