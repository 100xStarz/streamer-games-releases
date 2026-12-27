import { html } from '../../ui/dom.ts'
import { act, adjustButton, answerCard, choiceCard, desk, face, fullName, gameHeader, nameOf, names, nameTag, placeCard, points, portrait, ranking, timerRing, toLobby } from '../../ui/table.ts'
import { sentPicture } from '../../net/pictures.ts'
import { icons } from '../../ui/icons.ts'
import type { Icon } from '../../ui/table.ts'
import type { SoundName } from '../../ui/sounds.ts'
import type { Table } from '../../ui/table.ts'
import { fold } from '../shared.ts'
import { fromHsv, toHex } from './color.ts'
import pictureBank from './pictures.json' with { type: 'json' }
import { CATEGORY_COUNT, COLOR_NAME, columns, VALUES } from './rules.ts'
import { shape } from './shapes.ts'
import topicBank from './topics.json' with { type: 'json' }
import type { Category, PunktewandView } from './rules.ts'

const pickedIn = (v: PunktewandView) => v.setup!.places.filter((p) => p !== null)
const isShort = (v: PunktewandView) => columns.length - v.setup!.played.length < CATEGORY_COUNT
const tooFew = 'Zu wenig neue Fragen. Der Host kann gespielte Fragen in der Lobby zurücksetzen.'

function statusOf(v: PunktewandView, t: Table) {
  const mine = v.directorId === t.you
  const q = v.question
  if (v.phase === 'ranking') return 'Endstand'
  if (v.phase === 'setup') return pickedIn(v).length < CATEGORY_COUNT ? `Wählt zusammen ${CATEGORY_COUNT} Kategorien.` : mine ? 'Alle Plätze sind voll. Du kannst starten.' : `${nameOf(t, v.directorId)} startet gleich.`
  if (v.color) return v.color.picks ? 'Die Farbe ist aufgedeckt.' : mine ? 'Alle mischen gerade ihre Farbe.' : !v.color.mine ? 'Die anderen mischen ihre Farbe.' : v.color.mine.locked ? 'Festgelegt. Warte auf die anderen.' : 'Mische die Farbe, so gut du kannst.'
  if (!q) return v.turnId === t.you ? 'Du bist dran. Sag, welches Feld du willst.' : v.turnId ? `${nameOf(t, v.turnId)} ist dran und sucht ein Feld aus.` : 'Gerade ist niemand dran.'
  if (q.solvedBy) return `${nameOf(t, q.solvedBy) || 'Jemand'} holt ${q.value} Punkte.`
  if (q.answer) return 'Die Antwort ist aufgedeckt.'
  if (q.buzzed) return q.buzzed === t.you ? 'Du bist dran. Sag deine Antwort.' : `${nameOf(t, q.buzzed)} antwortet.`
  if (v.scores.every((s) => q.lockedOut.includes(s.id))) return 'Niemand darf mehr buzzern.'
  return 'Die Buzzer sind offen.'
}

const GROUPS: { name: string; icon: Icon; more: string[] }[] = [
  { name: 'Bilderrätsel', icon: 'picture', more: [] },
  { name: 'Gaming', icon: 'gamepad', more: ['cs', 'indie', 'konsolen', 'figuren'] },
  { name: 'Film & Serien', icon: 'film', more: ['film', 'serien'] },
  { name: 'Musik & Netz', icon: 'music', more: ['musik', 'streamer', 'youtuber'] },
  { name: 'Wissen', icon: 'bulb', more: ['wissenschaft'] },
  { name: 'Welt', icon: 'globe', more: ['erdkunde'] },
  { name: 'Alltag', icon: 'cup', more: ['sport'] },
]
const FROM_FILMS = ['wohnzimmer', 'requisite', 'drehort']
interface Block { name: string; columns: { column: Category; label: string }[] }

/** Every column once: in the block of its topic, the mixed one with the same name first. */
export const groups = GROUPS.map(({ name, icon, more }) => {
  const plain = (list: Category[]) => list.map((column) => ({ column, label: column.name }))
  const blocks: Block[] = topicBank.topics.filter((t) => t.group === name).map((t) => ({
    name: t.name,
    columns: [
      ...columns.filter((c) => !c.topic && c.name === t.name).map((column) => ({ column, label: 'Querbeet' })),
      ...plain(columns.filter((c) => t.categories.some((x) => x.id === c.id))),
    ],
  }))
  if (more.length) blocks.push({ name: 'Weitere', columns: plain(columns.filter((c) => more.includes(c.id))) })
  if (icon === 'picture') {
    const pictures = columns.filter((c) => pictureBank.categories.some((x) => x.id === c.id))
    blocks.push(
      { name: 'Film & Serien', columns: plain(pictures.filter((c) => FROM_FILMS.includes(c.id))) },
      { name: 'Figuren & Logos', columns: plain(pictures.filter((c) => !FROM_FILMS.includes(c.id))) },
    )
  }
  return { name, icon, blocks }
})

/** Blocks of all groups with the columns that contain every typed word. */
export function find(typed: string): Block[] {
  const words = fold(typed).split(/\s+/).filter(Boolean)
  return groups.flatMap((g) => g.blocks.map((b) => ({
    name: `${g.name} · ${b.name}`,
    columns: b.columns.filter(({ column, label }) => {
      const text = fold(`${b.name} ${column.name} ${label}`)
      return words.every((w) => text.includes(w))
    }),
  }))).filter((b) => b.columns.length)
}

const picker = ({ places, played }: NonNullable<PunktewandView['setup']>, t: Table, mine: boolean) => {
  const full = !places.includes(null)
  const searching = t.search.trim() !== ''
  const open = groups.find((g) => g.name === t.group) ?? groups[0]!
  const blocks = searching ? find(t.search) : open.blocks
  const isPicked = (c: Category) => places.some((p) => p?.id === c.id)
  return html`<div class="picker" data-key="picker">
    <ol class="places" aria-label="Kategorien an der Wand">
      ${places.map((p, i) => placeCard(i, p && columns.find((x) => x.id === p.id), p?.by ?? null, t, mine))}
      <li data-key="place-color"><span class="card place is-color"><strong>${COLOR_NAME}</strong><span class="by">${icons.lock}Immer dabei</span></span></li>
    </ol>
    <div class="browse">
      <nav class="groups" aria-label="Gruppen">${groups.map((g) => {
        const n = g.blocks.flatMap((b) => b.columns).filter((c) => isPicked(c.column)).length
        return html`<button class="group" data-do="group" data-id="${g.name}" aria-pressed="${!searching && g === open}" aria-label="${g.name}${n > 0 && `, ${n} gewählt`}">${icons[g.icon]}<span>${g.name}</span>${n > 0 && html`<b>${n}</b>`}</button>`
      })}</nav>
      <label class="find">${icons.search}<input type="search" name="search" data-key="search" value="${t.search}" placeholder="In allen Gruppen suchen" aria-label="In allen Gruppen suchen" maxlength="28" autocomplete="off" spellcheck="false" /></label>
      <div class="columns" data-key="columns-${searching ? 'search' : open.name}" role="group" aria-label="${searching ? 'Gefundene Kategorien' : open.name}" tabindex="0">
        ${blocks.map((b) => html`<section class="block" aria-label="${b.name}" data-key="${b.name}"><h3>${b.name}</h3><div class="mixed">
          ${b.columns.map(({ column: c, label }) => choiceCard({ id: c.id, name: label }, fullName(c), isPicked(c), played.includes(c.id), full))}
        </div></section>`)}
        ${!blocks.length && html`<p class="nothing">Nichts gefunden. Probier ein kürzeres Wort.</p>`}
      </div>
    </div>
  </div>`
}

const board = (v: PunktewandView, mine: boolean) => html`<div class="board" data-key="board" ${(v.question || v.color) && html`inert`}>
  ${v.categories.map((c) => html`<h2 class="${c.kind === 'color' && 'is-color'}">${c.topic && html`<small>${c.topic}</small>`}<span>${c.kind === 'picture' && icons.picture}${c.name}</span></h2>`)}
  ${VALUES.map((value, row) =>
    v.categories.map((c, i) =>
      c.open[row]
        ? html`<button class="card field" data-act="open" data-category="${i}" data-value="${value}" aria-label="${fullName(c)} für ${value}" ${!mine && html`disabled`}>${value}</button>`
        : html`<span class="slot" role="img" aria-label="${fullName(c)} für ${value}, gespielt">${value}</span>`,
    ),
  )}
</div>`

/** Opens out of the tile it belongs to. */
const panel = (v: PunktewandView, { category, value }: { category: number; value: number }, kind: string, content: unknown) => html`<article class="panel ${kind}" data-key="panel-${category}-${value}" style="--x:${((category + 0.5) / v.categories.length) * 100}%;--y:${((VALUES.indexOf(value) + 1.5) / (VALUES.length + 1)) * 100}%">
  <header><p class="category">${fullName(v.categories[category]!)}</p><p class="worth">${value}</p></header>
  ${content}
</article>`

const imageUrl = (name: string) => sentPicture(name) || new URL(`./images/${name}`, import.meta.url).href

function questionPanel(v: PunktewandView, t: Table) {
  const q = v.question!
  const who = q.solvedBy ?? q.buzzed
  const name = who && (nameOf(t, who) || 'Jemand')
  return panel(v, q, `${q.image ? 'has-image' : ''} ${q.text.length > 95 ? 'is-long' : ''}`, html`
    <h2>${q.text}</h2>
    ${q.image && html`<div class="picture"><img src="${imageUrl(q.image)}" alt="Bild zur Frage" /></div>`}
    ${q.answer && html`<p class="solution">${icons.check}<strong>${q.answer}</strong></p>`}
    <footer>
      ${who && portrait(t, who)}
      <p>${q.solvedBy ? `${name} holt ${q.value} Punkte` : q.buzzed ? `${name} antwortet` : q.timeUp ? 'Die Zeit ist um' : q.answer ? 'Aufgedeckt' : v.timer ? 'Die Buzzer sind offen' : 'Niemand antwortet'}</p>
      ${v.timer && timerRing(v.timer, t)}
    </footer>`)
}

const GREY = '#808080'

function colorPanel(v: PunktewandView, t: Table) {
  const c = v.color!
  if (c.picks) {
    const won = c.picks.filter((p) => p.won).map((p) => p.id)
    return panel(v, c, 'is-color is-result', html`
      <h2>${c.text}</h2>
      <div class="mixer">
        <div class="target"><i style="background:${c.target}"></i><p><strong>${c.target}</strong><span>${c.measured}</span></p></div>
        ${c.picks.length > 0
          ? html`<ol class="picks" style="--rows:${Math.ceil(c.picks.length / 3)}">${c.picks.map((p) => html`<li class="${p.won && 'is-won'}" data-key="${p.id}">
              <i style="background:${toHex(p.value)}"></i><span>${p.won && icons.crown}${nameTag(nameOf(t, p.id))}</span><b>${p.match} %</b>
            </li>`)}</ol>`
          : html`<p class="nothing">Niemand hat eine Farbe gemischt.</p>`}
      </div>
      <footer><p>${won.length ? `${names(t, won, 'und')} ${won.length > 1 ? 'holen je' : 'holt'} ${c.value} Punkte` : 'Dafür gibt es keine Punkte'}</p></footer>`)
  }
  const { h, s, v: bright, touched } = t.color
  const value = fromHsv(h, s, bright)
  const off = !c.mine || c.mine.locked
  const percent = (n: number) => Math.round(n * 100)
  return panel(v, c, 'is-color', html`
    <h2>${c.text}</h2>
    <div class="mixer">
      ${shape(c.shape, c.mine ? toHex(value) : GREY)}
      ${c.mine
        ? html`<div class="knobs" ${off && html`inert`}>
            <div class="shade" data-mix="shade" role="slider" tabindex="0" aria-label="Sättigung und Helligkeit" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent(s)}" aria-valuetext="${percent(s)} Prozent satt, ${percent(bright)} Prozent hell" style="--h:${Math.round(h * 360)};--left:${percent(s)}%;--top:${100 - percent(bright)}%"><i style="background:${toHex(value)}"></i></div>
            <div class="hue" data-mix="hue" role="slider" tabindex="0" aria-label="Farbton" aria-valuemin="0" aria-valuemax="360" aria-valuenow="${Math.round(h * 360)}" style="--left:${percent(h)}%"><i style="background:${toHex(fromHsv(h, 1, 1))}"></i></div>
          </div>`
        : html`<p class="note">${v.directorId === t.you ? 'Die Farbe steht nur bei dir rechts.' : 'Du kennst die Farbe schon und setzt diese Runde aus.'}</p>`}
    </div>
    <footer>
      <p>${c.locked.length} von ${v.scores.length} festgelegt</p>
      ${c.mine && html`<button class="primary" data-act="lock" data-value="${value}" ${(off || !touched) && html`disabled`}>${icons[off ? 'check' : 'lock']}<span>${off ? 'Festgelegt' : 'Festlegen'}</span></button>`}
      ${v.timer && timerRing(v.timer, t)}
    </footer>`)
}

function player(v: PunktewandView, t: Table, { id, score }: PunktewandView['scores'][number]) {
  const p = t.players.find((x) => x.id === id)
  if (!p) return ''
  const q = v.question
  const locked = q?.lockedOut.includes(id)
  const active = !v.color && (q ? (q.buzzed ?? q.solvedBy) : v.turnId) === id
  return html`<li class="tile c${p.color} ${active && 'is-active'} ${locked && 'is-locked'} ${!p.connected && 'is-away'}" data-key="${id}">
    ${face(p, t)}
    ${locked && html`<span class="mark">${icons.cross}Gesperrt</span>`}
    ${active && html`<span class="mark ${q?.solvedBy ? 'is-set' : 'is-turn'}">${q?.solvedBy && icons.check}${!q ? 'Dran' : q.solvedBy ? 'Richtig' : 'Antwortet'}</span>`}
    ${v.color && !v.color.picks && v.color.locked.includes(id) && html`<span class="mark is-set">${icons.check}Fertig</span>`}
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
  const c = v.color
  const done = c ? c.picks !== null : !!q && (q.answer !== null || q.solvedBy !== null)
  // The turn player lost the connection: the director lets the others answer.
  const waiting = q?.buzzers === 'closed' && !!q.buzzed && !t.players.find((p) => p.id === q.buzzed)?.connected
  return html`${c
    ? html`<div class="answer is-swatch"><small>Zielfarbe, nur für dich</small><i style="background:${c.target}"></i><p>${c.measured}</p></div>`
    : html`${answerCard(v.secret?.answer ?? null, v.secret?.accepted ?? [])}
    <div class="pair">
      ${act('right', 'check', 'Richtig', 'rule yes', !!q?.buzzed)}
      ${act('wrong', 'cross', 'Falsch', 'rule no', !!q?.buzzed)}
    </div>`}
    ${waiting ? act('buzzers', 'next', 'Buzzer öffnen', 'primary') : act('close', 'next', 'Zur Wand', 'primary', done)}
    <div class="toolbox">
      ${act('reveal', 'reveal', 'Auflösen', 'tool', c ? !done : !!q && !q.answer)}
      ${act('skip', 'skip', 'Überspringen', 'tool', !!(q || c) && !done)}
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
  if (v.color) return html`<p class="note">${v.color.picks ? 'Gleich geht es zurück zur Wand.' : v.color.mine?.locked ? 'Deine Farbe steht fest.' : v.color.mine ? 'Hier wird nicht gebuzzert. Alle mischen gleichzeitig.' : 'In der nächsten Runde bist du wieder dabei.'}</p>`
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

/** Whose turn it is, always in the same corner. */
const turn = (v: PunktewandView, t: Table) => html`<p class="turn ${!v.color && v.turnId === t.you && 'is-you'}">${v.color ? 'Alle raten' : v.turnId === t.you ? 'Du bist dran' : v.turnId ? html`${portrait(t, v.turnId)}<span>${nameOf(t, v.turnId)} ist dran</span>` : 'Niemand ist dran'}</p>`

export function punktewandScreen(v: PunktewandView, t: Table) {
  const mine = v.directorId === t.you
  const playing = v.phase !== 'setup' && v.phase !== 'ranking'
  return html`<main class="play punktewand" data-key="punktewand">
    ${gameHeader('Punktewand', statusOf(v, t), t)}
    <section class="stage">
      ${v.phase === 'setup'
        ? picker(v.setup!, t, mine)
        : v.phase === 'ranking'
          ? ranking(v.scores.map(({ id, score }) => ({ id, score, name: nameOf(t, id), picture: portrait(t, id) })))
          : html`${board(v, mine)}${v.question && questionPanel(v, t)}${v.color && colorPanel(v, t)}`}
    </section>
    ${playing && turn(v, t)}
    ${desk(v.directorId, t, mine ? controls(v, t) : corner(v, t))}
    <ul class="strip" aria-label="Punktestand">${v.scores.map((s) => player(v, t, s))}</ul>
  </main>`
}

export function punktewandSound({ question: a, color: c }: PunktewandView, { question: b, color: d }: PunktewandView): SoundName | null {
  if (c && !c.picks && d?.picks?.some((p) => p.won)) return 'right'
  if (!a || !b || a.text !== b.text) return null
  if (!a.timeUp && b.timeUp) return 'time'
  if (!a.buzzed && b.buzzed && b.lockedOut.length >= a.lockedOut.length && !a.solvedBy) return 'buzz'
  if (!a.solvedBy && b.solvedBy) return 'right'
  return b.lockedOut.length > a.lockedOut.length ? 'wrong' : null
}
