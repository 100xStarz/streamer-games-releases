import { html } from '../../ui/dom.ts'
import type { Html } from '../../ui/dom.ts'
import { icons } from '../../ui/icons.ts'
import { act, face, gameHeader, nameOf, names, nameTag, seats, timerRing } from '../../ui/table.ts'
import type { Table } from '../../ui/table.ts'
import lines from './lines.json' with { type: 'json' }
import { SPECIALS } from './rules.ts'
import type { Entry, Role, WerwoelfeView, Winner } from './rules.ts'

type Seat = WerwoelfeView['players'][number]

const sign = new URL('./emblem.webp', import.meta.url).href

const emblem = (body: Html) =>
  html`<svg class="emblem" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`

const ROLES: Record<Role, { name: string; text: string; emblem: Html }> = {
  werwolf: { name: 'Werwolf', text: 'Wählt nachts ein Opfer.', emblem: emblem(html`<path d="M8 6l8 8h16l8-8v18c0 8-8 12-12 18h-8C16 36 8 32 8 24z"/><path d="m16 23 5 3M32 23l-5 3M21 36h6"/>`) },
  dorf: { name: 'Dorfbewohner', text: 'Hat nur eine Stimme und gute Argumente.', emblem: emblem(html`<path d="M6 23 24 8l18 15M11 20v21h26V20"/><path d="M20 41V29h8v12"/>`) },
  seherin: { name: 'Seherin', text: 'Erfährt jede Nacht, ob jemand gut oder böse ist.', emblem: emblem(html`<path d="M4 24s7-12 20-12 20 12 20 12-7 12-20 12S4 24 4 24z"/><circle cx="24" cy="24" r="6"/>`) },
  hexe: { name: 'Hexe', text: 'Hat einen Heiltrank und einen Gifttrank.', emblem: emblem(html`<path d="M19 6h10M21 6v12L11 36c-2 4 0 6 3 6h20c3 0 5-2 3-6L27 18V6"/><path d="M15 30h18"/>`) },
  heiler: { name: 'Heiler', text: 'Schützt nachts jemanden vor den Wölfen, nie zweimal nacheinander dieselbe Person.', emblem: emblem(html`<path d="m24 5 16 6v12c0 10-7 16-16 20C15 39 8 33 8 23V11z"/><path d="M24 16v14M17 23h14"/>`) },
  amor: { name: 'Amor', text: 'Verliebt in der ersten Nacht zwei Personen. Stirbt eine, stirbt auch die andere.', emblem: emblem(html`<path d="M24 41S7 31 7 19a9 9 0 0 1 17-4 9 9 0 0 1 17 4c0 12-17 22-17 22z"/><path d="m13 31 24-20M31 10h7v7"/>`) },
  jaeger: { name: 'Jäger', text: 'Nimmt jemanden mit, wenn er stirbt. Außer durch Gift.', emblem: emblem(html`<circle cx="24" cy="24" r="13"/><path d="M24 5v12M24 31v12M5 24h12M31 24h12"/>`) },
  alte: { name: 'Der Alte', text: 'Übersteht den ersten Angriff. Tötet ihn das Dorf, verliert es alle Kräfte.', emblem: emblem(html`<path d="M15 20a9 9 0 0 1 18 0M15 20c-3 12 3 22 9 22s12-10 9-22"/><path d="M18 27c3-3 9-3 12 0M20 19v1M28 19v1"/>`) },
  depp: { name: 'Dorfdepp', text: 'Wird begnadigt, wenn das Dorf ihn wählt. Danach stimmt er nicht mehr ab.', emblem: emblem(html`<path d="M10 32C4 24 5 14 9 9c5 2 8 6 9 11 1-7 3-11 6-14 3 3 5 7 6 14 1-5 4-9 9-11 4 5 5 15-1 23z"/><path d="M10 40h28"/>`) },
  goethe: { name: 'Goethe', text: 'Verhext jede Nacht jemanden, der am Tag nur in Reimen sprechen darf.', emblem: emblem(html`<path d="M40 6C22 8 12 20 10 38c14 0 26-10 30-32z"/><path d="M6 43c4-10 12-18 22-25"/>`) },
  flugzeug: { name: 'Flugzeugträger', text: 'Schießt auf zwei Verdächtige, wenn ihn die Wölfe töten. Wählt ihn das Dorf, explodiert er.', emblem: emblem(html`<path d="M4 27h40l-6 13H11z"/><path d="M27 27v-8h8v8M31 19v-6M8 20l9-6 1 6"/>`) },
}

const WINNERS: Record<Winner, string> = { dorf: 'Das Dorf gewinnt', wolf: 'Die Werwölfe gewinnen', paar: 'Das Liebespaar gewinnt', niemand: 'Niemand gewinnt' }

const living = (v: WerwoelfeView) => v.players.filter((p) => p.alive)
const someone = (t: Table, id: string | undefined) => nameOf(t, id ?? null) || 'jemand'
const note = (text: unknown) => html`<p class="note">${text}</p>`

function statusOf(v: WerwoelfeView) {
  switch (v.phase) {
    case 'setup': return 'Rollen wählen'
    case 'deal': return 'Karten ansehen'
    case 'night': return `Nacht ${v.night}`
    case 'morning': return `Morgen ${v.night}`
    case 'day': return `Tag ${v.night}, Diskussion`
    case 'vote': return `Tag ${v.night}, ${v.tied ? 'Stichwahl' : 'Abstimmung'}`
    case 'last': return `Tag ${v.night}, letzte Worte`
    case 'over': return 'Spielende'
    default: return `Tag ${v.night}`
  }
}

/** The big line next to the subtitle: what everyone has to know now. */
function fact(v: WerwoelfeView, t: Table) {
  if (v.phase === 'deal') return `${v.players.filter((p) => p.done).length} von ${v.players.length} sind so weit`
  if (v.phase === 'shot') {
    const { id, role, picks } = v.shot!
    const who = `${someone(t, id)} ist ${role === 'jaeger' ? 'Jäger' : 'Flugzeugträger'}`
    return !picks.length ? who : v.dead.length ? `${names(t, picks, 'und')} getroffen. Tot: ${names(t, v.dead, 'und')}` : `${names(t, picks, 'und')} getroffen, niemand stirbt`
  }
  if (v.dead.length) return `Tot: ${names(t, v.dead, 'und')}`
  if (v.phase === 'morning') return v.line?.id.startsWith('tote-0') ? 'Niemand ist gestorben' : null
  if (v.phase === 'vote') return v.tied ? `Stichwahl: ${names(t, v.tied, 'oder')}?` : `${v.players.filter((p) => p.done).length} von ${living(v).filter((p) => !p.voteless).length} haben abgestimmt`
  if (v.phase === 'last') return `Letzte Worte: ${someone(t, v.loser!)}`
  if (v.phase === 'result') return v.tied ? `Gleichstand: ${names(t, v.tied, 'und')}` : v.loser && `Gewählt: ${someone(t, v.loser)}`
  return null
}

const tale = (v: WerwoelfeView, t: Table) => {
  const text = fact(v, t)
  return html`<section class="card tale">
    <div>
      ${text && html`<h2>${text}</h2>`}
      <p class="subtitle" aria-live="polite">${lines.find((l) => l.id === v.line?.id)?.text ?? ''}</p>
    </div>
    ${v.timer && timerRing(v.timer, t)}
  </section>`
}

/** Lies face down and shows its front only while it is held, because people stream their screen. */
function myCard(v: WerwoelfeView, t: Table) {
  const me = v.me!
  const { name, text, emblem } = ROLES[me.role]
  const pack = v.players.filter((p) => me.role === 'werwolf' && p.role === 'werwolf' && p.id !== t.you).map((p) => p.id)
  return html`<button class="mycard" data-key="mycard" aria-label="Deine Karte. Halten zum Ansehen.">
    <span class="back"><img src="${sign}" alt="" /><span>Karte halten zum Ansehen</span></span>
    <span class="front">
      ${emblem}<strong>${name}</strong><span>${text}</span>
      ${pack.length > 0 && html`<span>Mit dir: ${names(t, pack, 'und')}</span>`}
      ${me.lover && html`<span>Verliebt in ${someone(t, me.lover)}. Ihr stimmt nicht gegeneinander.</span>`}
      ${me.seen.length > 0 && html`<span>${me.seen.map((s) => `${someone(t, s.id)}: ${s.evil ? 'böse' : 'gut'}`).join(', ')}</span>`}
      ${me.powerless && html`<span>Der Alte ist tot, deine Kraft ist weg.</span>`}
    </span>
  </button>`
}

const roleCard = (v: WerwoelfeView, t: Table, role: Role) => {
  const { name, text, emblem } = ROLES[role]
  const { wolves, roles } = v.deck
  const free = Math.max(0, t.players.filter((p) => p.connected).length - wolves - roles.length)
  const n = role === 'werwolf' ? wolves : role === 'dorf' ? free : +roles.includes(role)
  const special = role !== 'werwolf' && role !== 'dorf'
  const inner = html`${emblem}<strong>${name}</strong><span>${text}</span>`
  return special && t.isHost
    ? html`<li><button class="card rolecard" data-act="role" data-id="${role}" aria-pressed="${n > 0}" ${!n && !free && html`disabled`}>${inner}${n > 0 && html`<i>${icons.check}</i>`}</button></li>`
    : html`<li><div class="card rolecard ${n > 0 && 'is-in'}">${inner}${special ? n > 0 && html`<i>${icons.check}</i>` : html`<i class="count">${n}</i>`}
        ${role === 'werwolf' && t.isHost && html`<div class="stepper">
          <button data-act="wolves" data-delta="-1" aria-label="Ein Werwolf weniger" ${wolves <= 1 && html`disabled`}>−</button>
          <button data-act="wolves" data-delta="1" aria-label="Ein Werwolf mehr" ${(wolves >= 3 || !free) && html`disabled`}>+</button>
        </div>`}
      </div></li>`
}

const setup = (v: WerwoelfeView, t: Table) =>
  html`<ul class="deck" aria-label="Rollen im Spiel">${(['werwolf', 'dorf', ...SPECIALS] as Role[]).map((r) => roleCard(v, t, r))}</ul>`

/** Someone's picture. At night everyone else is only an avatar. */
function person(v: WerwoelfeView, t: Table, s: Seat, cams = v.phase !== 'night') {
  const p = t.players.find((x) => x.id === s.id)
  if (!p) return ''
  const { turn } = v
  const picks = turn?.picks ?? []
  // The couple cannot vote against each other, but a missing button would show everyone who it is.
  const taboo = turn?.kind === 'vote' && v.me!.lover === s.id && (!v.tied || v.tied.includes(s.id))
  const pick = turn && !turn.done && !v.paused && (turn.targets.includes(s.id) || taboo)
  const chosen = picks.includes(s.id)
  const label = turn?.kind === 'vote' ? (chosen ? 'Deine Stimme' : 'Stimme geben') : turn?.kind === 'hexe' ? (chosen ? 'Wird vergiftet' : 'Vergiften') : chosen ? 'Gewählt' : 'Wählen'
  const wanted = turn?.pack.filter((x) => x.pick === s.id).map((x) => x.id) ?? []
  // The other wolves are known, but only to me: they stand on my card, not here.
  const role = s.role && (v.log || s.role !== 'werwolf') ? ROLES[s.role].name : null
  const active = v.shot?.id === s.id || v.tied?.includes(s.id) || (v.loser === s.id && s.alive)
  return html`<li class="tile c${p.color} ${active && 'is-active'} ${!s.alive && 'is-out'} ${v.dead.includes(s.id) && 'is-hit'} ${chosen && 'is-chosen'} ${v.phase === 'vote' && s.done && 'is-voted'} ${!p.connected && 'is-away'}" data-key="${s.id}">
    ${face(p, cams ? t : { ...t, live: () => false })}
    ${s.votes !== null ? html`<span class="votes" aria-label="${s.votes} ${s.votes === 1 ? 'Stimme' : 'Stimmen'}">${s.votes}</span>` : v.phase === 'vote' && s.done && html`<span class="mark is-done" role="img" aria-label="Abgestimmt">${icons.check}</span>`}
    ${!s.alive ? html`<span class="mark">Tot</span>` : wanted.length > 0 ? html`<span class="mark">${names(t, wanted, 'und')}</span>` : s.voteless && html`<span class="mark">Ohne Stimme</span>`}
    <div class="nameplate">${nameTag(p.name)}${role && html`<small>${role}</small>`}</div>
    ${pick && html`<button class="vote" data-act="pick" data-id="${s.id}" aria-pressed="${chosen}" aria-label="${p.name}: ${label}"><span>${label}</span></button>`}
  </li>`
}

const crowd = (v: WerwoelfeView, t: Table, list: Seat[], cams?: boolean, label = 'Alle Spieler') => seats('ring', label, list.map((s) => person(v, t, s, cams)), !v.log)

function night(v: WerwoelfeView, t: Table) {
  const { turn } = v
  const at = (id: string) => v.players.find((p) => p.id === id)!
  if (turn?.kind === 'paar') return html`<div class="awake" data-key="paar"><h1>Ihr seid verliebt</h1>${crowd(v, t, [at(v.me!.lover!)])}</div>`
  if (turn) {
    const [first] = turn.picks
    const seen = turn.kind === 'seherin' && turn.done && v.me!.seen.find((s) => s.id === first)
    const ask = turn.done ? 'Fertig. Gleich schläfst du wieder ein.' : turn.kind === 'amor' ? 'Wähle zwei Personen' : turn.kind === 'werwolf' && turn.pack.length ? 'Einigt euch auf eine Person' : turn.kind === 'hexe' && !turn.targets.length ? 'Möchtest du etwas tun?' : 'Wähle eine Person'
    return html`<div class="awake ${turn.pack.length > 0 && 'has-pack'}" data-key="awake">
      <h1 role="status">${seen ? `${someone(t, seen.id)} ist ${seen.evil ? 'böse' : 'gut'}` : ask}</h1>
      ${turn.pack.length > 0 && crowd(v, t, turn.pack.map((x) => at(x.id)), true, 'Mit dir wach')}
      ${turn.targets.length > 0 && crowd(v, t, v.players.filter((p) => turn.targets.includes(p.id)), false, 'Auswahl')}
    </div>`
  }
  if (v.log) return crowd(v, t, v.players)
  return html`<div class="asleep" data-key="asleep"><h1>${v.me ? 'Du schläfst' : 'Das Dorf schläft'}</h1><p>${v.me ? 'Bleib still und warte auf den Morgen.' : 'Du schaust zu. Bleib still.'}</p></div>`
}

const DID: Record<Entry['what'], (who: string) => string> = {
  amor: (x) => `Amor verliebte ${x}.`,
  heiler: (x) => `Heiler schützte ${x}.`,
  werwolf: (x) => `Wölfe wählten ${x}.`,
  hexe: (x) => `Hexe: ${x}.`,
  heilung: (x) => `Hexe heilte ${x}.`,
  gift: (x) => `Hexe vergiftete ${x}.`,
  seherin: (x) => `Seherin sah ${x} an.`,
  goethe: (x) => `Goethe verhexte ${x}.`,
  tote: (x) => `Tot am Morgen: ${x}.`,
  jaeger: (x) => `Jäger traf ${x}.`,
  flugzeug: (x) => `Jets flogen auf ${x}.`,
  wahl: (x) => `Vom Dorf gewählt, tot: ${x}.`,
}
const chronicle = (v: WerwoelfeView, t: Table) => html`<ol class="chronicle" tabindex="0" aria-label="Was nachts geschah">
  ${[...Map.groupBy(v.log!, (e) => e.night)].map(([n, entries]) => html`<li><strong>Nacht ${n}</strong> ${entries.map((e) => DID[e.what](e.ids.length ? e.ids.map((id) => someone(t, id)).join(' und ') : 'niemanden').replace('Tot am Morgen: niemanden', 'Tot am Morgen: niemand')).join(' ')}</li>`)}
</ol>`

const over = (v: WerwoelfeView, t: Table) => html`<section class="card ending" data-key="over">
  <h1>${WINNERS[v.winner!]}</h1>
  <ul>${v.players.map((s) => {
    const p = t.players.find((x) => x.id === s.id)
    return p && html`<li class="c${p.color} ${!s.alive && 'is-dead'}" data-key="${s.id}">${ROLES[s.role!].emblem}${nameTag(p.name)}<span>${ROLES[s.role!].name}${!s.alive && ', tot'}</span></li>`
  })}</ul>
  ${chronicle(v, t)}
</section>`

function stage(v: WerwoelfeView, t: Table) {
  if (v.phase === 'setup') return setup(v, t)
  if (v.phase === 'over') return over(v, t)
  if (v.phase === 'night') return night(v, t)
  if (v.phase !== 'deal') return crowd(v, t, v.players)
  if (!v.me) return html`<div class="asleep"><h1>Die Karten sind verteilt</h1><p>Diese Runde läuft schon. Du schaust zu.</p></div>`
  return html`<div class="dealt" data-key="deal">${myCard(v, t)}${v.turn && act('done', 'check', v.turn.done ? 'Gemerkt' : 'Ich kenne meine Karte', 'primary', !v.turn.done)}</div>`
}

/** What you can do right now, besides clicking on a picture. */
function controls(v: WerwoelfeView, t: Table) {
  const { turn, me } = v
  if (v.phase === 'setup') {
    const here = t.players.filter((p) => p.connected).length
    const cards = v.deck.wolves + v.deck.roles.length
    if (!t.isHost) return note(`${here} Personen spielen mit. Der Host wählt die Rollen.`)
    return html`${note(v.fits ? `${here} Personen spielen mit. Klick auf die Rollen, die dabei sein sollen.` : here < 5 ? 'Ihr braucht mindestens 5 Personen.' : cards > here ? `Das sind ${cards} Karten für ${here} Personen. Nimm welche heraus.` : 'Es sind zu viele Werwölfe.')}
      ${act('deal', 'shuffle', 'Rollen verteilen', 'primary', v.fits)}`
  }
  if (v.phase === 'over') return html`${note(t.isHost ? 'Noch eine Nacht?' : 'Der Host entscheidet, wie es weitergeht.')}${t.isHost && html`${act('again', 'restart', 'Noch eine Runde', 'primary')}<button class="secondary" data-do="stop">${icons.leave}<span>Zur Lobby</span></button>`}`
  if (v.phase === 'deal') return note('Merk dir deine Karte und verrate sie niemandem.')
  if (turn?.kind === 'hexe') {
    const { victim, canHeal, heal, canPoison } = turn.hexe!
    return html`<p class="ask">${!canHeal ? 'Dein Heiltrank ist leer.' : victim ? html`Angegriffen: <strong>${victim === t.you ? 'du selbst' : someone(t, victim)}</strong>` : 'Heute wurde niemand angegriffen.'}</p>
      ${canHeal && victim && html`<button class="secondary" data-act="heal" aria-pressed="${heal}" ${turn.done && html`disabled`}>${icons.heart}<span>${heal ? 'Wird geheilt' : 'Heilen'}</span></button>`}
      <p class="ask">${canPoison ? 'Zum Vergiften auf ein Bild klicken.' : 'Dein Gifttrank ist leer.'}</p>
      ${act('done', 'check', 'Fertig', 'primary', !turn.done)}`
  }
  if (turn?.kind === 'vote') return note(turn.done || turn.picks.length ? 'Deine Stimme ist drin. Du kannst sie noch ändern.' : 'Klick auf ein Bild. Niemand sieht, wen du wählst.')
  if (turn?.kind === 'werwolf') return note(turn.pack.length ? 'Niemand stirbt, wenn ihr euch nicht einigt.' : 'Klick auf ein Bild.')
  if (turn && turn.kind !== 'paar') {
    const enough = turn.kind === 'shot' ? turn.picks.length > 0 : turn.picks.length === turn.max
    return html`${note(turn.done ? 'Deine Wahl steht.' : turn.max === 2 ? 'Klick auf zwei Bilder.' : 'Klick auf ein Bild.')}${act('done', 'check', 'Bestätigen', 'primary', enough && !turn.done)}`
  }
  if (!me) return note('Du schaust zu.')
  if (v.log) return html`${note('Du bist tot. Bleib still und verrate nichts.')}${chronicle(v, t)}`
  if (!me.alive) return note('Du bist tot.')
  if (me.rhyme) return note('Du bist verhext: Sprich heute nur in Reimen.')
  if (v.phase === 'day') return note('Redet miteinander. Wer verhält sich seltsam?')
  if (v.phase === 'last') return note(v.loser === t.you ? 'Sag deine letzten Worte.' : 'Hört zu.')
  return null
}

const corner = (v: WerwoelfeView, t: Table) => {
  const p = t.players.find((x) => x.id === t.you)
  return html`<aside class="desk is-mine" aria-label="Dein Platz">
    <div class="own">
    ${v.phase === 'night' && p && html`<div class="seat c${p.color}" data-key="${p.id}">${face(p, t)}<div class="nameplate">${nameTag(p.name)}<small>${v.me ? 'Du' : 'Zuschauer'}</small></div></div>`}
    ${v.me && !['deal', 'over'].includes(v.phase) && myCard(v, t)}
    </div>
    <div class="moves">
    ${controls(v, t)}
    <div class="toolbox">
      ${t.isHost && v.phase === 'day' && v.timer && html`${act('extend', 'plus', '1 Minute')}${act('openVote', 'next', 'Abstimmen')}`}
      <button class="tool" data-do="voice" aria-pressed="${t.voice}">${t.voice ? icons.sound : icons.mute}<span>${t.voice ? 'Stimme an' : 'Stimme aus'}</span></button>
      ${t.isHost && !['setup', 'over'].includes(v.phase) && act('pause', 'pause', 'Pause')}
    </div>
    </div>
  </aside>`
}

export function werwoelfeScreen(v: WerwoelfeView, t: Table) {
  const dark = v.phase === 'night' || v.winner === 'wolf' || v.winner === 'niemand'
  return html`<main class="play werwoelfe ${dark && 'is-night'} ${!!v.log && v.phase !== 'over' && 'is-ghost'}" data-key="werwoelfe">
    <div class="sky" aria-hidden="true"><i class="day"></i><i class="dusk"></i><i class="moon"></i></div>
    ${gameHeader('Werwölfe', statusOf(v), t, sign)}
    <section class="stage">${stage(v, t)}</section>
    ${tale(v, t)}
    ${corner(v, t)}
    ${v.paused && html`<div class="moment" role="alert" data-key="pause"><div class="card notice">
      <h2>Pause</h2>
      <p>${t.isHost ? 'Alle Uhren stehen.' : 'Der Host hat das Spiel angehalten.'}</p>
      ${t.isHost && html`${act('pause', 'next', 'Weiter', 'primary')}<button class="quiet" data-do="stop">Runde abbrechen</button>`}
    </div></div>`}
  </main>`
}
