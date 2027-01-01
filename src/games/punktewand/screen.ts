import { html } from '../../ui/dom.ts'
import { directed, modeSetting, ranks, teamCount, teamHint, teamName, teamPicker, teamShape, teamTotals } from '../../ui/setup.ts'
import { act, adjustButton, answerCard, choiceCard, desk, face, fullName, gameHeader, nameOf, names, nameTag, placeCard, points, portrait, secondsLeft, timerRing, toLobby } from '../../ui/table.ts'
import { sentPicture } from '../../net/pictures.ts'
import { icons } from '../../ui/icons.ts'
import type { Icon } from '../../ui/table.ts'
import type { SoundName } from '../../ui/sounds.ts'
import type { Table } from '../../ui/table.ts'
import { fold } from '../shared.ts'
import { fromHsv, GREY, toHex } from './color.ts'
import { sizeAt } from './paint.ts'
import pictureBank from './pictures.json' with { type: 'json' }
import { CATEGORY_COUNT, COLOR_NAME, columns, TEAM_MIN, VALUES } from './rules.ts'
import topicBank from './topics.json' with { type: 'json' }
import type { Category, PunktewandView } from './rules.ts'

const emblem = new URL('./emblem.webp', import.meta.url).href
const BUZZERS = { dead: new URL('./buzzer-dead.webp', import.meta.url).href, armed: new URL('./buzzer-armed.webp', import.meta.url).href, pressed: new URL('./buzzer-pressed.webp', import.meta.url).href }

const pickedIn = (v: PunktewandView) => v.setup!.places.filter((p) => p !== null)
const isShort = (v: PunktewandView) => columns.length - v.setup!.played.length < CATEGORY_COUNT
const tooFew = 'Zu wenig neue Fragen. Der Host kann gespielte Fragen in der Lobby zurücksetzen.'

/** The entry for the teams in the list of groups. */
const TEAMS = 'teams'
/** Everyone first lands where they pick their team, and then with the categories. */
const atTeams = (v: PunktewandView, t: Table) => !!v.teams && !t.search.trim() && (t.group === TEAMS || (!t.group && v.teams.free.includes(t.you)))
const teamOf = (v: PunktewandView, id: string | null) => v.scores.find((s) => s.id === id)?.team

/** What is missing before the start. Nothing else locks the button. */
function missing(v: PunktewandView, t: Table, more: string) {
  const n = pickedIn(v).length
  if (isShort(v)) return tooFew
  const team = v.fits ? null : teamHint(v.teams!, TEAM_MIN, directed(v.directorId, t))
  return `${n} von ${CATEGORY_COUNT} gewählt${n < CATEGORY_COUNT && !team ? more : ''}${team ? `. ${team}` : ''}`
}

function statusOf(v: PunktewandView, t: Table) {
  const mine = v.directorId === t.you
  const q = v.question
  if (v.phase === 'ranking') return 'Endstand'
  if (v.phase === 'setup') return pickedIn(v).length < CATEGORY_COUNT ? `Wählt zusammen ${CATEGORY_COUNT} Kategorien.` : !v.fits ? 'Alle brauchen ein Team.' : mine ? 'Alle Plätze sind voll. Du kannst starten.' : `${nameOf(t, v.directorId)} startet gleich.`
  if (v.color?.picks) {
    const won = v.color.picks.filter((p) => p.won).map((p) => p.id)
    if (won.length > 2) return `${won.length} Leute holen je ${v.color.value} Punkte.`
    return won.length ? `${names(t, won, 'und')} ${won.length > 1 ? 'holen je' : 'holt'} ${v.color.value} Punkte.` : 'Dafür gibt es keine Punkte.'
  }
  if (v.color) return mine ? 'Alle mischen gerade ihre Farbe.' : !v.color.mine ? 'Die anderen mischen ihre Farbe.' : v.color.mine.locked ? 'Festgelegt. Warte auf die anderen.' : 'Mische die Farbe, so gut du kannst.'
  if (!q) return v.turnId === t.you ? 'Du bist dran. Sag, welches Feld du willst.' : v.turnId ? `${nameOf(t, v.turnId)} ist dran und sucht ein Feld aus.` : 'Gerade ist niemand dran.'
  if (q.solvedBy) return `${nameOf(t, q.solvedBy) || 'Jemand'} holt ${q.value} Punkte${teamOf(v, q.solvedBy) === undefined ? '' : ` für ${teamName(teamOf(v, q.solvedBy)!)}`}.`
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

const picker = (v: PunktewandView, t: Table, mine: boolean) => {
  const { places, played } = v.setup!
  const d = directed(v.directorId, t)
  const teaming = atTeams(v, t)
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
        return html`<button class="group" data-do="group" data-id="${g.name}" aria-pressed="${!searching && !teaming && g === open}" aria-label="${g.name}${n > 0 && `, ${n} gewählt`}">${icons[g.icon]}<span>${g.name}</span>${n > 0 && html`<b>${n}</b>`}</button>`
      })}</nav>
      <div class="finder">${!teaming && html`<label class="find">${icons.search}<input type="search" name="search" data-key="search" value="${t.search}" placeholder="In allen Gruppen suchen" aria-label="In allen Gruppen suchen" maxlength="28" autocomplete="off" spellcheck="false" /></label>`}
        ${(mine || v.teams) && modeSetting(v.mode, d)}
        ${teaming && teamCount(v.teams!, d)}
        ${v.teams && html`<button class="tool toteams" data-do="group" data-id="${TEAMS}" aria-pressed="${teaming}">${icons.people}<span>${v.teams.free.length ? `${v.teams.free.length} ohne Team` : 'Teams'}</span></button>`}
      </div>
      ${teaming ? teamPicker(v.teams!, d) : html`<div class="columns" data-key="columns-${searching ? 'search' : open.name}" role="group" aria-label="${searching ? 'Gefundene Kategorien' : open.name}" tabindex="0">
        ${blocks.map((b) => html`<section class="block" aria-label="${b.name}" data-key="${b.name}"><h3>${b.name}</h3><div class="mixed">
          ${b.columns.map(({ column: c, label }) => choiceCard({ id: c.id, name: label }, fullName(c), isPicked(c), played.includes(c.id), full))}
        </div></section>`)}
        ${!blocks.length && html`<p class="nothing">Nichts gefunden. Probier ein kürzeres Wort.</p>`}
      </div>`}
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

/** The picture in one colour. paint.ts fills it, because the pixels are too many for markup. */
const canvas = (c: NonNullable<PunktewandView['color']>, value: number, label: string, half = false) => {
  const [w, h] = sizeAt(c.size, half ? 2 : 1)
  return html`<canvas data-paint="${value}" data-grey="${c.pictures.grey}" data-mask="${c.pictures.mask}" ${half && html`data-half="1"`} width="${w}" height="${h}" role="img" aria-label="${label}"></canvas>`
}

function colorRound(v: PunktewandView, t: Table) {
  const c = v.color!
  const { h, s, v: bright, touched } = t.color
  const own = fromHsv(h, s, bright)
  const off = !c.mine || c.mine.locked
  const percent = (n: number) => Math.round(n * 100)
  // Before the reveal a player only sees the own colour, the director sees everyone's.
  const colorOf = (id: string) => c.picks?.find((p) => p.id === id)?.value ?? c.live?.find((p) => p.id === id)?.value ?? (id === t.you && c.mine && !c.picks ? own : GREY)
  return html`<section class="round ${c.picks && 'is-result'}" data-key="round-${c.pictures.grey}" style="--ratio:${c.size[0] / c.size[1]};--row:${v.scores.length > 6 ? 6 : 8.5}rem">
    <header>
      <p class="category">${fullName(v.categories[c.category]!)}</p>
      ${c.picks
        ? html`<p class="countdown is-right">${icons.check}Richtige Antwort</p>`
        : v.timer && html`<p class="countdown ${secondsLeft(v.timer, t.age) <= 5 && 'is-low'}" role="timer" aria-label="Noch ${secondsLeft(v.timer, t.age)} Sekunden">${secondsLeft(v.timer, t.age)}</p>`}
      <p class="worth">${c.value}</p>
    </header>
    <div class="canvas ${c.mine && !c.picks && 'has-knobs'}">
      <div class="big">${c.picks
        ? html`<img data-key="full" src="${sentPicture(c.pictures.full!)}" alt="${c.name}" />`
        : canvas(c, c.mine ? own : GREY, 'Bild, in dem eine Farbe fehlt')}</div>
      ${!c.picks && (c.mine
        ? html`<div class="knobs" ${off && html`inert`}>
            <div class="shade" data-mix="shade" role="slider" tabindex="0" aria-label="Sättigung und Helligkeit" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent(s)}" aria-valuetext="${percent(s)} Prozent satt, ${percent(bright)} Prozent hell" style="--h:${Math.round(h * 360)};--left:${percent(s)}%;--top:${100 - percent(bright)}%"><i style="background:${toHex(own)}"></i></div>
            <div class="hue" data-mix="hue" role="slider" tabindex="0" aria-label="Farbton" aria-valuemin="0" aria-valuemax="360" aria-valuenow="${Math.round(h * 360)}" style="--left:${percent(h)}%"><i style="background:${toHex(fromHsv(h, 1, 1))}"></i></div>
            <button class="primary" data-act="lock" data-value="${own}" ${(off || !touched) && html`disabled`}>${icons[off ? 'check' : 'lock']}<span>${off ? 'Festgelegt' : 'Festlegen'}</span></button>
          </div>`
        : v.directorId !== t.you && html`<p class="note">Du kennst die Farbe schon und setzt diese Runde aus.</p>`)}
    </div>
    ${c.picks && html`<p class="named"><i style="background:${c.target}"></i><strong>${c.name}</strong></p>`}
    <ul class="copies" aria-label="Die Farben von allen">${v.scores.map(({ id }) => {
      const pick = c.picks?.find((p) => p.id === id)
      return html`<li data-key="${id}" class="${pick?.won && 'is-won'}">
        <div class="big">${canvas(c, colorOf(id), `Bild von ${nameOf(t, id)}`, true)}</div>
        ${c.picks && html`<p>${pick ? `${pick.match} %` : '–'}<b>${pick?.won && html`${icons.crown}+${c.value}`}</b></p>`}
      </li>`
    })}</ul>
  </section>`
}

function player(v: PunktewandView, t: Table, { id, team, score }: PunktewandView['scores'][number]) {
  const p = t.players.find((x) => x.id === id)
  if (!p) return ''
  const q = v.question
  const locked = q?.lockedOut.includes(id)
  const shape = team ?? v.teams?.lists.findIndex((ids) => ids.includes(id))
  const active = !v.color && v.phase !== 'ranking' && (q ? (q.buzzed ?? q.solvedBy) : v.turnId) === id
  return html`<li class="tile c${p.color} ${active && 'is-active'} ${locked && 'is-locked'} ${!p.connected && 'is-away'}" data-key="${id}">
    ${face(p, t)}
    ${locked && html`<span class="mark">${icons.cross}Gesperrt</span>`}
    ${active && html`<span class="mark ${q?.solvedBy ? 'is-set' : 'is-turn'}">${q?.solvedBy && icons.check}${!q ? 'Dran' : q.solvedBy ? 'Richtig' : 'Antwortet'}</span>`}
    ${v.color && !v.color.picks && v.color.locked.includes(id) && html`<span class="mark is-set">${icons.check}Fertig</span>`}
    ${v.color && !v.color.picks && html`<i class="dot ${v.color.locked.includes(id) && 'is-set'}"></i>`}
    ${t.adjusting && html`<div class="stepper">
      <button data-act="score" data-id="${id}" data-delta="-100" aria-label="${p.name} 100 Punkte abziehen">−</button>
      <button data-act="score" data-id="${id}" data-delta="100" aria-label="${p.name} 100 Punkte geben">+</button>
    </div>`}
    <div class="nameplate">${nameTag(p.name)}<output class="score ${score < 0 && 'is-minus'}">${shape !== undefined && shape >= 0 && teamShape(shape)}${points(score)}</output></div>
  </li>`
}

function controls(v: PunktewandView, t: Table) {
  const q = v.question
  if (v.phase === 'setup') {
    const picked = pickedIn(v)
    return html`<p class="note">${missing(v, t, '. Alle dürfen mitwählen.')}</p>
      ${act('begin', 'next', 'Los geht’s', 'primary', picked.length === CATEGORY_COUNT && v.fits)}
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
    ? html`<div class="answer is-swatch"><small>Zielfarbe, nur für dich</small><strong>${c.name}</strong><i style="background:${c.target}"></i><p>${c.measured}</p></div>`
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
  if (v.phase === 'setup') return html`<p class="note">${missing(v, t, '. Such mit aus!')}</p>`
  if (v.phase === 'ranking') return html`<p class="note">${t.isHost ? 'Zurück zur Lobby geht es hier.' : 'Gleich geht es zurück in die Lobby.'}</p>${t.isHost && toLobby}`
  if (v.color) return html`<p class="note">${v.color.picks ? 'Gleich geht es zurück zur Wand.' : v.color.mine?.locked ? 'Deine Farbe steht fest.' : v.color.mine ? 'Hier wird nicht gebuzzert. Alle mischen gleichzeitig.' : 'In der nächsten Runde bist du wieder dabei.'}</p>`
  const q = v.question
  const can = canBuzz(v, t.you)
  const hint = !q
    ? v.turnId === t.you ? 'Du bist dran. Such dir ein Feld aus.' : 'Noch zu'
    : q.lockedOut.includes(t.you) ? v.teamScores.length ? 'Dein Team ist für diese Frage gesperrt' : 'Für diese Frage gesperrt'
    : can ? 'Klicken oder Leertaste'
    : q.buzzed === t.you ? (q.buzzers === 'closed' ? 'Du bist dran. Sag deine Antwort.' : 'Du warst zuerst dran')
    : q.buzzed && q.buzzers === 'closed' ? `Öffnet, wenn ${nameOf(t, q.buzzed)} falsch antwortet`
    : 'Noch zu'
  return html`<div class="buzzer">
    <button data-act="buzz" class="${q?.buzzers === 'open' && q.buzzed === t.you && 'is-pressed'}" ${!can && html`disabled`}>
      ${Object.entries(BUZZERS).map(([state, src]) => html`<img class="is-${state}" src="${src}" alt="" />`)}<span>Buzzer</span>
    </button>
    <p>${hint}</p>
  </div>`
}

/** Whose turn it is, always in the same corner. */
const turn = (v: PunktewandView, t: Table) => !v.color && teamOf(v, v.turnId) !== undefined ? html`<p class="turn has-team ${v.turnId === t.you && 'is-you'}">${teamShape(teamOf(v, v.turnId)!)}<span class="${nameOf(t, v.turnId).length > 9 && 'is-long'}"><small>${teamName(teamOf(v, v.turnId)!)} ist dran</small>${v.turnId === t.you ? 'Du wählst' : nameOf(t, v.turnId)}</span></p>` : html`<p class="turn ${!v.color && v.turnId === t.you && 'is-you'}">${v.color ? 'Alle raten' : v.turnId === t.you ? 'Du bist dran' : v.turnId ? html`${portrait(t, v.turnId)}<span class="${nameOf(t, v.turnId).length > 9 && 'is-long'}">${nameOf(t, v.turnId)} ist dran</span>` : 'Niemand ist dran'}</p>`

export function punktewandScreen(v: PunktewandView, t: Table) {
  const mine = v.directorId === t.you
  const playing = v.phase !== 'setup' && v.phase !== 'ranking'
  // The tiles of a team stand together.
  const sorted = v.teamScores.length ? { ...v, scores: v.scores.toSorted((a, b) => (a.team ?? 0) - (b.team ?? 0)) } : v
  return html`<main class="play punktewand ${playing && v.teamScores.length > 0 && 'has-teams'} ${v.color && 'is-coloring'} ${v.phase === 'setup' && 'is-setup'}" data-key="punktewand">
    ${gameHeader('Punktewand', statusOf(v, t), t, emblem)}
    ${playing && v.teamScores.length > 0 && html`<div class="totals">${teamTotals(v.teamScores)}</div>`}
    <section class="stage">
      ${v.phase === 'setup'
        ? picker(v, t, mine)
        : v.phase === 'ranking'
          ? ranks(v.scores, v.teamScores, t)
          : html`${board(v, mine)}${v.question && questionPanel(v, t)}${v.color && colorRound(sorted, t)}`}
    </section>
    ${playing && turn(v, t)}
    ${desk(v.directorId, t, mine ? controls(v, t) : corner(v, t))}
    <ul class="strip" aria-label="Punktestand">${sorted.scores.map((s) => player(v, t, s))}</ul>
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
