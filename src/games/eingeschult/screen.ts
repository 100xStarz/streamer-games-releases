import { html } from '../../ui/dom.ts'
import { icons } from '../../ui/icons.ts'
import { afterGame, cancel, directed, hostOnly } from '../../ui/setup.ts'
import type { SoundName } from '../../ui/sounds.ts'
import { act, adjustButton, answerCard, desk, face, gameHeader, nameOf, nameTag, portrait, ranking, seats, timerRing, toLobby } from '../../ui/table.ts'
import type { Table } from '../../ui/table.ts'
import { INKS } from './ink.ts'
import { FINALE_QUESTIONS, LIVES, PLAYERS_MIN, QUESTIONS, SPIES, SUBJECTS } from './rules.ts'
import type { EingeschultView, PupilView } from './rules.ts'

const emblem = new URL('./emblem.webp', import.meta.url).href
const classOf = (number: number) => Math.ceil(number / SUBJECTS.length)
const pupil = (v: EingeschultView, id: string | null) => v.pupils.find((p) => p.id === id)
/** The canvas is open for this player's pen. */
export const mayDraw = (v: EingeschultView, you: string) => v.phase === 'question' && !v.closed && !!v.mine && !pupil(v, you)?.done

function statusOf(v: EingeschultView) {
  if (v.phase === 'setup') return 'Vor dem Start'
  if (v.phase === 'over') return 'Spielende'
  return v.phase === 'finale' ? 'Schnelldurchlauf' : `Klasse ${v.grade}, Frage ${v.number} von ${QUESTIONS}`
}

/** The lives: a six in the circle for every one that is gone. */
const sixes = (p: PupilView) => html`<span class="sixes" role="img" aria-label="${LIVES - p.lives} von ${LIVES} Sechsen">${Array.from({ length: LIVES }, (_, i) => html`<i>${i < LIVES - p.lives && html`<b>6</b>`}</i>`)}</span>`
const looks = (p: PupilView) => html`<span class="looks" role="img" aria-label="Noch ${p.spies} von ${SPIES} Spickern" title="Spicker">${Array.from({ length: SPIES }, (_, i) => html`<i class="${i >= p.spies && 'is-used'}">${icons.spy}</i>`)}</span>`

const state = (v: EingeschultView, p: PupilView) =>
  p.out
    ? html`<span class="mark is-gone">Raus</span>`
    : v.phase !== 'question' || v.closed
      ? null
      : p.done
        ? html`<span class="mark is-done" role="img" aria-label="Fertig">${icons.check}</span>`
        : p.writing && html`<span class="mark is-writing" role="img" aria-label="Schreibt">${icons.pen}</span>`

function tile(v: EingeschultView, t: Table, p: PupilView) {
  const who = t.players.find((x) => x.id === p.id)
  if (!who) return ''
  const director = v.directorId === t.you
  const target = t.adjusting && !director && p.id !== t.you && !p.out
  const played = v.finale?.players.find((x) => x.id === p.id)
  return html`<li class="tile c${who.color} ${(p.out || (v.finale && !played)) && 'is-out'} ${!who.connected && 'is-away'}" data-key="${p.id}">
    ${face(who, t)}
    ${v.finale
      ? played && html`<span class="mark">${played.played ? `${played.right} richtig` : 'Kommt noch dran'}</span>`
      : t.adjusting && director
        ? html`<div class="stepper">
            <button data-act="life" data-id="${p.id}" data-delta="-1" aria-label="${who.name} ein Leben abziehen" ${!p.lives && html`disabled`}>−</button>
            <button data-act="life" data-id="${p.id}" data-delta="1" aria-label="${who.name} ein Leben geben" ${p.lives === LIVES && html`disabled`}>+</button>
          </div>`
        : target
          ? html`<button class="vote" data-act="spy" data-id="${p.id}" aria-label="Bei ${who.name} spicken"><span>Spicken</span></button>`
          : state(v, p)}
    <div class="nameplate">${nameTag(who.name)}${!v.finale && html`<div class="chances">${sixes(p)}${looks(p)}</div>`}</div>
  </li>`
}

const board = (v: EingeschultView, t: Table, text: string, extra?: unknown) => html`<section class="blackboard" aria-label="Tafel" data-key="blackboard">
  <div class="chalk ${text.length > 80 && 'is-long'}" data-key="${v.number}-${text}">
    <p>${v.phase === 'finale' ? 'Schnelldurchlauf' : html`Klasse ${v.grade}<b>${v.subject}</b>`}</p>
    <h2>${text}</h2>
    ${v.solution && html`<p class="written" data-key="solution"><span>${v.solution}</span></p>`}
  </div>
  ${extra}
  ${v.timer ? timerRing(v.timer, t) : v.closed && html`<strong class="timeup">Zeit um</strong>`}
</section>`

const sheet = (name: string) => html`<canvas class="paper" width="1000" height="500" data-key="${name}" data-ink="${name}"></canvas>`

/** All canvases at once. Beside each one is who wrote it, or what the director can do with it. */
function sheets(v: EingeschultView, t: Table) {
  const marking = v.phase === 'marking'
  const list = v.pupils.filter((p) => (marking ? p.sheet : !p.out))
  const cols = list.length < 2 ? 1 : list.length < 5 ? 2 : 3
  const director = v.directorId === t.you
  return html`<ul class="sheets ${marking && 'is-open'}" data-key="sheets-${v.number}-${marking}" style="--cols:${cols};--rows:${Math.ceil(list.length / cols)}" aria-label="Blätter">${list.map((p) => {
    const who = t.players.find((x) => x.id === p.id)
    if (!who) return ''
    const button = (mark: 'right' | 'wrong', word: string) => html`<button class="verdict ${mark}" data-act="mark" data-id="${p.id}" data-value="${Number(mark === 'right')}" aria-pressed="${p.mark === mark}" aria-label="${who.name}: ${word}">${mark === 'right' ? icons.check : icons.cross}<span>${word}</span></button>`
    return html`<li class="sheet c${who.color} ${p.mark && `is-${p.mark}`}" data-key="${p.id}">
      ${p.sheet ? sheet(p.sheet) : html`<div class="paper" data-key="empty"></div>`}
      <div class="side">${marking && director
        ? html`${button('right', 'Richtig')}${button('wrong', 'Falsch')}`
        : html`<div class="head">${face(who, t)}</div>${marking
          ? html`<strong class="stamp ${p.mark ?? 'is-open'}">${p.mark === 'right' ? html`${icons.check}Richtig` : p.mark === 'wrong' ? html`${icons.cross}Falsch` : 'Offen'}</strong>`
          : state(v, p)}`}</div>
      <p class="label">${nameTag(who.name)}${sixes(p)}${p.peeked.length > 0
        ? html`<small class="peeked">${icons.spy}<span>${p.peeked.map((id, i) => html`<b>${i ? 'und ' : 'bei '}${nameOf(t, id)}</b>`)}</span></small>`
        : looks(p)}</p>
    </li>`
  })}</ul>`
}

const TOOL = (id: number, on: boolean) => html`<button class="ink ink-${id}" data-do="ink" data-id="${id}" aria-pressed="${on}" aria-label="${INKS[id]}" title="${INKS[id]}"><i></i>${id === 4 && html`${icons.eraser}<span>Radierer</span>`}</button>`

function pad(v: EingeschultView, t: Table) {
  const { ink, wide, used, blank, full } = t.pen
  const open = mayDraw(v, t.you)
  return html`<div class="desktop ${!open && 'is-shut'}" data-key="desktop">
    <div class="pens" role="group" aria-label="Stifte" ${!open && html`inert`}>
      ${INKS.map((_, i) => TOOL(i, i === ink))}
      ${[false, true].map((w) => html`<button class="ink width ${w && 'is-wide'}" data-do="wide" data-id="${Number(w)}" aria-pressed="${w === wide}" aria-label="${w ? 'Dick' : 'Dünn'}" title="${w ? 'Dick' : 'Dünn'}"><i></i></button>`)}
      <button class="tool" data-do="undo" title="Strg+Z" ${!used && html`disabled`}>${icons.undo}<span>Rückgängig</span></button>
      <button class="tool" data-do="wipe" ${blank && html`disabled`}>${icons.bin}<span>Leeren</span></button>
    </div>
    <div class="pad"><canvas class="paper is-lined" data-pad data-key="pad-${v.mine}" width="2000" height="1000" role="img" aria-label="Dein Blatt"></canvas>
      ${open ? full && html`<p class="over">Dein Blatt ist voll. Mach etwas rückgängig.</p>` : html`<p class="over">${v.closed ? html`${icons.lock}Die Zeit ist um` : html`${icons.check}Abgegeben`}</p>`}
    </div>
  </div>`
}

/** What a player can do while writing. */
function myDesk(v: EingeschultView, t: Table) {
  const me = pupil(v, t.you)
  if (!me) return html`<p class="note">Diese Partie läuft schon. Du schaust zu.</p>`
  if (me.out) return html`<p class="note">Drei Sechsen: Du bist raus und schaust zu.</p>`
  if (v.phase !== 'question') return html`<p class="note">${v.phase === 'class' ? 'Gleich kommt die erste Frage.' : 'Die Spielleitung schaut sich eure Antworten an.'}</p>`
  const others = v.pupils.some((p) => p.id !== me.id && !p.out)
  return html`${v.peeks.map((x) => html`<figure class="peek" data-key="${x.sheet}">${sheet(x.sheet)}<figcaption>${icons.spy}<span>${nameOf(t, x.id)}</span></figcaption></figure>`)}
    <div class="foot">
      ${!v.closed && !me.done && me.spies > 0 && others && html`<button class="secondary" data-do="adjust" aria-pressed="${t.adjusting}">${t.adjusting ? icons.cross : icons.spy}<span>${t.adjusting ? 'Doch nicht' : `Spicken, noch ${me.spies}`}</span></button>`}
      ${!v.closed && (me.done ? act('goon', 'pen', 'Weiterschreiben', 'secondary') : act('done', 'check', 'Fertig', 'primary'))}
    </div>`
}

function controls(v: EingeschultView, t: Table) {
  const open = v.pupils.filter((p) => p.sheet && !p.mark).length
  const marking = v.phase === 'marking'
  const writing = v.phase === 'question' && !v.closed
  return html`${v.answer && answerCard(v.answer.text, v.answer.accepted)}
    ${marking
      ? html`${act('solve', 'bulb', v.solution ? 'Lösung gezeigt' : 'Lösung zeigen', 'secondary', !v.solution)}
        ${act('next', 'next', v.last ? 'Zum Finale' : 'Nächste Frage', 'primary', !open)}
        ${open > 0 && html`<p class="why">Noch ${open} ${open === 1 ? 'Blatt' : 'Blätter'} ohne Urteil.</p>`}`
      : act('close', 'end', 'Zeit beenden', 'primary', writing)}
    <div class="toolbox">
      ${act('strike', 'skip', 'Frage streichen', 'tool', marking || v.phase === 'question')}
      ${adjustButton('Leben', t)}
      ${act('finale', 'bolt', 'Finale starten')}
      ${act('end', 'end', 'Beenden')}
    </div>`
}

function running(v: EingeschultView, t: Table) {
  const director = v.directorId === t.you
  const me = pupil(v, t.you)
  const writing = v.phase === 'question' && !director && !!me && !me.out
  const tiles = v.pupils.map((p) => tile(v, t, p))
  const arrival = v.phase === 'class'
  const open = !(director && t.adjusting) && (v.phase === 'marking' || (director && v.phase === 'question'))
  return html`
    <section class="stage">
      ${arrival
        ? html`<section class="blackboard is-arrival" data-key="class-${v.grade}"><div class="chalk"><p>${v.grade > 1 ? 'Versetzt in' : 'Eingeschult in'}</p><h2>Klasse ${v.grade}</h2></div></section>`
        : html`${board(v, t, v.question!.text)}${writing ? pad(v, t) : open ? sheets(v, t) : seats('tiles', 'Spieler', tiles)}`}
    </section>
    ${desk(v.directorId, t, director ? controls(v, t) : myDesk(v, t))}
    ${(writing || arrival) && html`<ul class="strip" aria-label="Spieler">${tiles}</ul>`}`
}

function finale(v: EingeschultView, t: Table) {
  const { step, turn, results, players } = v.finale!
  const director = v.directorId === t.you
  const name = nameOf(t, turn)
  const right = results.filter(Boolean).length
  const left = players.some((p) => !p.played)
  const text = step === 'run' ? v.question!.text : step === 'done' ? `${name}: ${right} von ${FINALE_QUESTIONS} richtig` : turn ? `${name} ist dran` : 'Wer noch fehlt, ist gerade offline.'
  const large = (id: string | null, role: string) => {
    const p = t.players.find((x) => x.id === id)
    return p && html`<div class="large c${p.color}" data-key="large-${p.id}">${face(p, t)}<div class="nameplate">${nameTag(p.name)}<small>${role}</small></div></div>`
  }
  return html`
    <section class="stage">
      ${board(v, t, text, turn && html`<div class="tally" role="status" aria-label="${right} richtig"><strong>${right}</strong><small>richtig</small></div>`)}
      ${turn && html`<ol class="beads" aria-label="Antworten">${Array.from({ length: FINALE_QUESTIONS }, (_, i) => html`<li class="${results[i] === undefined ? '' : results[i] ? 'is-yes' : 'is-no'}" aria-label="${i + 1}: ${results[i] === undefined ? 'offen' : results[i] ? 'richtig' : 'falsch'}">${results[i] === undefined ? i + 1 : results[i] ? icons.check : icons.cross}</li>`)}</ol>`}
      <div class="duo">${large(turn, 'Im Finale')}${large(v.directorId, 'Spielleitung')}</div>
    </section>
    ${director && desk(null, t, html`
      ${step === 'run'
        ? html`${answerCard(v.answer!.text, v.answer!.accepted)}
          <div class="pair"><button class="rule yes" data-act="right">${icons.check}Richtig</button><button class="rule no" data-act="wrong">${icons.cross}Falsch</button></div>`
        : step === 'ready' && turn
          ? html`<p class="note">${FINALE_QUESTIONS} Fragen in 120 Sekunden. ${name} antwortet laut.</p>${act('go', 'bolt', 'Los geht’s', 'primary')}`
          : html`<p class="note">${step === 'done' ? 'Geschafft!' : 'Ihr könnt warten oder das Spiel abschließen.'}</p>${act('next', 'next', left && step === 'done' ? 'Weiter' : 'Zum Ergebnis', 'primary')}`}
      <div class="toolbox">${act('end', 'end', 'Beenden')}</div>`)}
    <ul class="strip" aria-label="Alle anderen">${v.pupils.filter((p) => p.id !== turn).map((p) => tile(v, t, p))}</ul>`
}

/** Everyone sees that somebody is spying, but not on whom. */
const flash = (v: EingeschultView, t: Table) => {
  const p = v.phase === 'question' && t.players.find((x) => x.id === v.spied?.id)
  return p && html`<div class="flash" role="status" data-key="spied-${v.spied!.n}"><p class="c${p.color}">${icons.spy}<span>${p.name} spickt</span></p></div>`
}

const results = (v: EingeschultView, t: Table) => ranking(v.ranking.map(({ id, score, right, out }) => ({
  id, name: nameOf(t, id), score, picture: portrait(t, id), shown: right !== null ? `${right} richtig` : out ? `Klasse ${classOf(out)}, Frage ${out}` : 'Noch dabei',
})))

export function eingeschultScreen(v: EingeschultView, t: Table) {
  if (v.phase === 'setup' || v.phase === 'over') {
    const d = directed(v.directorId, t)
    const hint = v.fits ? null : `Es braucht mindestens ${PLAYERS_MIN} Personen, die mitspielen.`
    return html`<main class="play eingeschult has-bar" data-key="eingeschult">
      ${gameHeader('Eingeschult', statusOf(v), t, emblem)}
      <section class="stage">${v.phase === 'over' ? results(v, t) : html`<div class="options-page" data-key="setup">
        <p class="plan">Klasse 1 bis 13, vier Fächer pro Klasse. Drei Sechsen und du bist raus. Spicken darfst du zweimal.</p>
        ${seats('tiles', 'Es spielen', d.players.map((p) => html`<li class="tile c${p.color} ${!p.connected && 'is-away'}" data-key="${p.id}">${face(p, t)}<div class="nameplate">${nameTag(p.name)}</div></li>`))}
      </div>`}</section>
      ${desk(v.directorId, t, v.phase === 'over'
        ? html`${afterGame(d, 'Die Spielleitung')}${t.isHost && v.directorId !== t.you && toLobby}`
        : html`${hostOnly(d, html`<p class="note">${hint ?? 'Alles bereit.'}</p>${act('begin', 'next', 'Los geht’s', 'primary', v.fits)}`, hint ?? 'Die Spielleitung startet gleich.')}${cancel(d)}`)}
    </main>`
  }
  const writes = v.phase === 'class' || !!v.mine
  return html`<main class="play eingeschult is-running ${v.finale ? 'is-finale' : writes && 'has-strip'} ${v.peeks.length > 0 && 'has-peeks'}" data-key="eingeschult-running">
    ${gameHeader('Eingeschult', statusOf(v), t, emblem)}
    ${v.finale ? finale(v, t) : running(v, t)}
    ${flash(v, t)}
  </main>`
}

export function eingeschultSound(a: EingeschultView, b: EingeschultView, you: string): SoundName | null {
  if (b.phase === 'class' && a.phase !== 'class') return 'bell'
  if (b.spied && a.spied?.n !== b.spied.n) return 'joker'
  const marks = b.finale?.results ?? []
  if (b.finale && a.finale?.turn === b.finale.turn && marks.length > a.finale!.results.length) return marks.at(-1) ? 'right' : 'wrong'
  if (b.phase !== 'marking') return null
  if (b.pupils.some((p) => p.out && !pupil(a, p.id)?.out)) return 'heart'
  const [before, now] = [pupil(a, you)?.mark, pupil(b, you)?.mark]
  return now && now !== before ? now : null
}
