// Renders the real game screens with sample data. Open with #<scene>,<people>.
import '@fontsource-variable/big-shoulders/wght.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '../../src/style.css'
import '../../src/ui/game.css'
import '../../src/games/werwoelfe/screen.css'
import '../../src/games/hoehertiefer/screen.css'
import '../../src/games/gleichewelle/screen.css'
import '../../src/games/stadtlandfluss/screen.css'
import '../../src/games/steilkurve/screen.css'
import { categories as pool } from '../../src/games/hoehertiefer/rules.ts'
import type { HoeherTieferView } from '../../src/games/hoehertiefer/rules.ts'
import { hoeherTieferScreen } from '../../src/games/hoehertiefer/screen.ts'
import type { GleicheWelleView } from '../../src/games/gleichewelle/rules.ts'
import { gleicheWelleScreen } from '../../src/games/gleichewelle/screen.ts'
import waves from '../../src/games/gleichewelle/topics.json' with { type: 'json' }
import { categories as fields } from '../../src/games/stadtlandfluss/rules.ts'
import type { Answer, StadtLandFlussView } from '../../src/games/stadtlandfluss/rules.ts'
import { stadtLandFlussScreen } from '../../src/games/stadtlandfluss/screen.ts'
import steep from '../../src/games/steilkurve/questions.json' with { type: 'json' }
import type { Joker, SteilkurveView } from '../../src/games/steilkurve/rules.ts'
import { steilkurveScreen } from '../../src/games/steilkurve/screen.ts'
import { paint } from '../../src/games/punktewand/paint.ts'
import { punktewandScreen } from '../../src/games/punktewand/screen.ts'
import paints from '../../src/games/punktewand/colors.json' with { type: 'json' }
import wackel from '../../src/games/wackelkandidat/questions.json' with { type: 'json' }
import { columns } from '../../src/games/punktewand/rules.ts'
import type { PunktewandView } from '../../src/games/punktewand/rules.ts'
import { wackelkandidatScreen } from '../../src/games/wackelkandidat/screen.ts'
import type { Candidate, WackelkandidatView } from '../../src/games/wackelkandidat/rules.ts'
import { werwoelfeScreen } from '../../src/games/werwoelfe/screen.ts'
import type { Entry, Role, WerwoelfeView } from '../../src/games/werwoelfe/rules.ts'
import { games } from '../../src/games/registry.ts'
import { takePicture } from '../../src/net/pictures.ts'
import { LOOK } from '../../src/net/protocol.ts'
import type { PlayerView } from '../../src/net/protocol.ts'
import { html, render } from '../../src/ui/dom.ts'
import { homeScreen } from '../../src/ui/home.ts'
import { icons, logo } from '../../src/ui/icons.ts'
import { backdrop, library } from '../../src/ui/library.ts'
import { friendsButton, friendsPanel, inviteNotice, settingsButton, settingsPanel } from '../../src/ui/panels.ts'
import type { Friend, Friends } from '../../src/ui/panels.ts'
import { backButton, roster } from '../../src/ui/table.ts'
import type { Table } from '../../src/ui/table.ts'

const [scene = 'board', people = '10'] = location.hash.slice(1).split(',')
const names = ['Dörte', 'Annegret', 'Björn', 'Maximilian-Pauls', 'Cemal', 'Emil', 'Frauke', 'Heidi', 'Ingo', 'Jörg']
const players: PlayerView[] = names.slice(0, Number(people)).map((name, i) => ({
  id: `p${i}`, name, color: i, figure: i % LOOK.figure, mood: [0, 1, 2, 0, 5, 3, 4, 1, 0, 2][i]!, extra: [4, 1, 0, 6, 3, 8, 0, 5, 2, 7][i]!, peerId: '', cam: i % 3 !== 2, connected: i !== 7,
}))
const rivals = players.slice(1)

// style.mjs shows every screen with the button in all its states. The longest question is the widest one.
const BACK = { on: backButton(true), off: backButton(false), asks: backButton(true, 'Lobby beenden?') }
let back: keyof typeof BACK = scene.endsWith('-asks') ? 'asks' : scene.endsWith('-off') ? 'off' : 'on'

// The friends, by how many there are. All times hang on today's noon.
const noon = new Date().setHours(12, 0, 0, 0)
const friend = (i: number): Friend => ({
  color: i % 10, figure: (i * 3 + 1) % LOOK.figure, mood: [0, 1, 2, 4, 3, 0][i % 6]!, extra: [0, 4, 1, 0, 6, 3, 0, 5][i % 8]!,
  tag: `K7QM4X${'ABCDEFGHJK'[i % 10]}${2 + Math.floor(i / 10)}`, name: ['Lena', 'Maximilian-Pauls', 'Tobi', 'Kathi', 'Yusuf', 'Mira', 'Finn', 'Wilhelmine-Anna', 'Jo', 'Pascal'][i % 10]!,
  state: (['open', 'game', 'online', 'offline', 'lobby', 'online'] as const)[i] ?? 'offline', count: 4, game: 'Höher oder Tiefer',
  seen: noon - [0, 0, 0, 3, 0, 0, 26, 50, 500, 9000][i % 10]! * 3_600_000 - i * 60_000, invited: i === 5,
})
const some30 = scene.startsWith('friends-30')
const circle: Friends = {
  tag: 'K7QM4XRD', tagShown: scene.endsWith('tag'), tagCopied: scene.endsWith('tag'), canInvite: true, editing: scene.endsWith('edit'), removing: scene.endsWith('edit') ? friend(1).tag : null,
  list: scene === 'friends-empty' ? [] : Array.from({ length: some30 ? 30 : scene.startsWith('friends-3') ? 3 : 7 }, (_, i) => friend(i)),
  requests: scene === 'friends-news' ? [friend(17), friend(11)].map((f) => ({ ...f, state: 'online' as const })) : [], elsewhere: scene === 'friends-elsewhere', hidden: scene === 'friends-hidden', open: /^friends-(news|30|closed)$/.test(scene) ? scene !== 'friends-closed' : null,
  joining: scene === 'friends-news' || scene === 'library-asks' ? { tag: friend(0).tag, text: 'Deine Lobby endet dann für alle.' } : null, waiting: scene === 'friends-news' ? ['P8FS2WQA'] : [],
  invites: /invite|news|^board$/.test(scene) ? [friend(0).tag] : [], error: scene.endsWith('tag') ? 'Dieser Tag ist nicht vollständig. Er hat 8 Zeichen.' : null,
}
const silent = scene === 'settings-muted'
const options = settingsPanel({
  levels: { all: 80, effects: 45, voice: 100, muted: silent }, silent: false, fullscreen: false, lessMotion: silent, cameras: [{ id: 'a', name: 'Logitech HD Pro Webcam C920 (046d:082d)' }], camera: 'a', preview: silent,
  cameraError: scene === 'settings-error' ? 'Windows blockiert die Kamera. Erlaube sie unter Einstellungen, Datenschutz, Kamera.' : null, hidden: silent, newTag: silent, version: '2.1.0', report: html`<button class="quiet">${icons.copy}<span>Diagnose kopieren</span></button>`,
})
/** Outside a running game the friends are at the edge of the window. */
const outside = /^(home|library|friends|settings|roster-library|back-shelf)/.test(scene)
const around = (content: unknown) => html`${content}${outside && friendsButton(circle, true)}${friendsPanel(circle)}${options}${/invite$|^library-asks$/.test(scene) && inviteNotice(friend(0), circle.joining)}`

const table = (you: string): Table => ({
  back: BACK[back],
  you,
  players,
  isHost: you === 'p1',
  search: scene === 's-search' ? 'st' : ['s-search-none', 'setup-search-none'].includes(scene) ? 'xyz' : scene === 'setup-search' ? 'POKÉMON' : '',
  group: /^setup(-full-end|-player-some-end)?$/.test(scene) ? 'Gaming' : scene === 'setup-player-full' ? 'Musik & Netz' : '',
  color: scene === 'color-start' ? { h: 0, s: 0, v: 0.5, touched: false } : { h: 0.09, s: 0.82, v: 0.93, touched: true },
  adjusting: ['adjust', 'hearts-adjust', 'joker', 'k-adjust', 'k-adjust-reveal', 'k-spy-hidden'].includes(scene),
  age: 0,
  voice: scene !== 'w-day-host',
  live: (p) => p.cam && p.connected,
  tools: html`<div class="tools"><button class="quiet">${icons.cam}<span>Kamera an</span></button>${you === 'p1' && roster(players, you, 'p2')}${outside ? null : friendsButton(circle, false)}${settingsButton(false)}<button class="quiet">${icons.leave}<span>${you === 'p1' ? 'Wirklich für alle?' : 'Verlassen'}</span></button></div>`,
})

const wall: PunktewandView = {
  timer: null, phase: 'board', directorId: 'p0', turnId: rivals.length > 2 ? 'p3' : 'p2', setup: null, color: null, canUndo: true,
  categories: ['Minecraft', 'Retro-Spiele', 'Internetkultur', 'Wohnzimmer', 'Erdkunde', 'Farbtreffer'].map((name, i) => ({
    name,
    topic: null,
    kind: i === 3 ? 'picture' as const : i === 5 ? 'color' as const : null,
    open: [i % 2 === 0, i !== 3, i < 4, true, i !== 1],
  })),
  scores: rivals.map((p, i) => ({ id: p.id, score: [700, -200, 1100, 0, 400, 300, -500, 900, 100][i]! })),
  question: null,
  secret: null,
}
const asked: PunktewandView['question'] = {
  category: 4, value: 300, text: 'Welcher Fluss fließt durch Wien, Budapest und Belgrad?', image: null,
  answer: null, buzzers: 'open', buzzed: null, lockedOut: [], solvedBy: null, timeUp: false,
}
const longest = (all: { answer: string; accepted: string[] }[]) => all.reduce((a, b) => (b.answer.length + b.accepted.join().length > a.answer.length + a.accepted.join().length ? b : a))
const wallSecret = longest(columns.flatMap((c) => c.questions))
const wobbleSecret = longest(wackel.questions)
const ring = { total: 5000, left: 4000, running: true }
const longText = columns.flatMap((c) => c.questions).reduce((a, b) => (b.question.length > a.question.length ? b : a)).question

// The longest questions show whether the panel has room enough.
const wrong = [
  { text: 'Eigene Frage der Spielleitung', answer: null },
  ...wackel.questions.toSorted((a, b) => (b.question + b.answer).length - (a.question + a.answer).length).slice(0, 10).map((q) => ({ text: q.question, answer: q.answer })),
]
const marks = (list: boolean[]): Candidate['results'] => list.map((right, i) => right || wrong[i]!)

const wobble: WackelkandidatView = {
  directorId: 'p0', round: 2, phase: 'question', sudden: false, activeId: 'p2', turnsLeft: 4, tied: null, mustDecide: false, canUndo: true,
  candidates: rivals.map((p, i) => ({
    id: p.id, hearts: [3, 2, 1, 2, 3, 0, 1, 2, 3][i]!, joker: i % 2 === 0,
    results: marks([[true, true], [false], [true], [false], [true], [], [true], [false], [true]][i]!), voted: false, votes: null,
  })),
  question: { topic: 'Natur', text: 'Welches Säugetier legt Eier und hat einen Schnabel wie eine Ente?', level: 'medium', answer: null, ruled: null, passedBy: null },
  timer: { total: 30_000, left: 18_000, running: true }, myVote: null, heartLoss: null, secret: null,
}
const voting: WackelkandidatView = {
  ...wobble, phase: 'vote', activeId: null, question: null, timer: { total: 60_000, left: 41_000, running: true },
  candidates: wobble.candidates.map((c, i) => ({ ...c, results: c.hearts ? marks([i % 2 === 0, true, i % 3 !== 0]) : [], voted: c.hearts > 0 && i % 2 === 0 })),
}
const votes = [0, 4, 1, 0, 2, null, 0, 1, 0]
const revealed: WackelkandidatView = {
  ...voting, phase: 'reveal', timer: null, candidates: voting.candidates.map((c, i) => ({ ...c, voted: false, votes: votes[i]! })),
}

const picking: PunktewandView = {
  ...wall, phase: 'setup', turnId: null, canUndo: false, categories: [], scores: wall.scores.map((s) => ({ ...s, score: 0 })),
  setup: { places: Array(5).fill(null), played: columns.filter((_, i) => i % 23 === 7).map((c) => c.id) },
}
// The longest names, a mixed category, a drawn one and the longest player name.
const [strafen, snacks] = ['t-sagen-unterwelt-strafen', 't-2000er-suesses-snacks']
const places = [{ id: strafen, by: 'p1' }, { id: 'essen', by: 'p2' }, { id: snacks, by: rivals.length > 2 ? 'p3' : 'p2' }, { id: 't-weihnachten-lieder', by: null }, { id: 't-zelda-figuren', by: 'p0' }]
const some: PunktewandView = { ...picking, setup: { ...picking.setup!, places: places.map((p, i) => (i === 1 || i === 4 ? null : p)) } }
const all: PunktewandView = { ...picking, setup: { ...picking.setup!, places } }
const mixedWall: PunktewandView = {
  ...wall,
  categories: [...places.map(({ id }, i) => { const c = columns.find((x) => x.id === id)!; return { name: c.name, topic: c.topic ?? null, kind: null, open: wall.categories[i]!.open } }), wall.categories[5]!],
}
// A picture that is as wide as it may be, the narrowest one with the longest question, and the longest answer.
const pictured: PunktewandView['question'] = { ...asked, category: 3, value: 100, text: 'In welcher Serie steht dieses Sofa?', image: 'bild-001.webp' }
const wideAnswer = longest(columns.flatMap((c) => c.questions).filter((q) => q.image))
const longestPicture = columns.flatMap((c) => c.questions).filter((q) => q.image).reduce((a, b) => (b.question.length > a.question.length ? b : a)).question
// A wide picture, and for "-tall" the tallest one with the longest name.
const task = paints.tasks.find((t) => t.id === (scene.endsWith('-tall') ? 'farbe-slack' : 'farbe-brasilien'))!
const files = import.meta.glob<string>('../../src/games/punktewand/colors/*.webp', { eager: true, query: '?inline', import: 'default' })
for (const [name, kind] of [['grey', 'grau'], ['mask', 'maske'], ['full', 'voll']]) takePicture({ t: 'picture', name: name!, at: 0, data: files[`../../src/games/punktewand/colors/${task.file}-${kind}.webp`]!.split(',')[1]! })
const mixing: NonNullable<PunktewandView['color']> = {
  category: 5, value: task.value, pictures: { grey: 'grey', mask: 'mask', full: null }, size: scene.endsWith('-tall') ? [640, 640] : [640, 448], locked: rivals.filter((_, i) => i % 3 === 1).map((p) => p.id),
  mine: { value: 0xed8b2b, locked: false }, live: null, name: null, target: null, measured: null, picks: null,
}
const colored = (part: Partial<typeof mixing>, you = 'p1') => punktewandScreen({ ...wall, phase: 'color', color: { ...mixing, ...part }, timer: part.picks ? null : { total: 30_000, left: 17_000, running: true } }, table(you))
const seen = { name: task.name, target: task.target, measured: paints.tasks.reduce((a, b) => (b.measured.length > a.measured.length ? b : a)).measured }
const over = { pictures: { grey: 'grey', mask: 'mask', full: 'full' } }
const shades = [0xefd52a, 0xf5c33b, 0xe8e04a, 0xd9b01f, 0xc9d63c, 0xf0a030, 0x9bbf3a, 0x808080, 0x3355cc]
const compared = (won: number) => rivals.map((p, i) => ({ id: p.id, value: shades[i]!, match: [98, 93, 91, 85, 80, 74, 61, 40, 0][i]!, won: i < won }))

// Sample entries only: they show that the wall of covers holds more games.
const page = (content: unknown) => html`<main class="library" data-key="library">${backdrop([{ key: 'a', game: games[0]! }])}<header><div class="lead">${BACK[back]}<div class="wordmark">${logo}<span>Streamer Games</span></div></div>
  <div class="room"><span>Code</span><output class="code">P8FSWQ</output><button class="quiet">${icons.copy}<span>Kopieren</span></button></div>${table('p1').tools}</header>
  ${content}</main>`
const shelf = (n: number) => page(library(Array.from({ length: n }, (_, i) => ({ ...games[i % games.length]!, id: `g${i}` })), players))

// Werwölfe: everyone plays. p3 has the longest name.
const cast: Role[] = ['werwolf', 'seherin', 'hexe', 'flugzeug', 'werwolf', 'jaeger', 'goethe', 'amor', 'heiler', 'dorf']
const others = players.slice(1).map((p) => p.id)
const village: WerwoelfeView = {
  phase: 'night', night: 2, deck: { wolves: 2, roles: ['seherin', 'hexe', 'heiler', 'amor', 'jaeger', 'goethe', 'flugzeug'] }, fits: true,
  players: players.map((p, i) => ({ id: p.id, alive: i !== 2 && i !== 8, role: null, done: false, votes: null, voteless: false })),
  called: 'seherin', line: { id: 'seherin-erste', n: 1, age: 0 }, timer: null, paused: false,
  me: { role: 'seherin', alive: true, lover: null, rhyme: false, powerless: false, seen: [] },
  turn: null, tied: null, dead: [], loser: null, shot: null, winner: null, log: null,
}
const round = (part: Partial<WerwoelfeView>, you = 'p1') => werwoelfeScreen({ ...village, ...part }, table(you))
const clock = (total: number, left: number) => ({ total: total * 1000, left: left * 1000, running: true })
const myTurn = (kind: NonNullable<WerwoelfeView['turn']>['kind'], part: Partial<NonNullable<WerwoelfeView['turn']>> = {}) =>
  ({ timer: clock(25, 17), turn: { kind, picks: [], max: 1, targets: others.slice(1), done: false, pack: [], hexe: null, ...part } })
const said = (id: string) => ({ line: { id, n: 1, age: 0 } })
const day: Partial<WerwoelfeView> = { phase: 'day', called: null, timer: clock(240, 151), ...said('diskussion.1') }
const known = village.players.map((p, i) => ({ ...p, role: cast[i]! }))
const chronicle: Entry[] = [1, 2, 3, 4].flatMap((night) => [
  ...(night === 1 ? [{ night, what: 'amor' as const, ids: ['p1', 'p4'] }] : []),
  { night, what: 'heiler', ids: ['p3'] }, { night, what: 'werwolf', ids: ['p2'] }, { night, what: 'heilung', ids: ['p2'] }, { night, what: 'gift', ids: ['p3'] },
  { night, what: 'seherin', ids: ['p4'] }, { night, what: 'goethe', ids: ['p3'] }, { night, what: 'tote', ids: ['p3', 'p1'] }, { night, what: 'jaeger', ids: ['p3'] }, { night, what: 'wahl', ids: ['p3'] },
])

// Höher oder Tiefer. The longest texts of the content show whether there is room.
const seated = players.map((p) => p.id)
const longer = <T>(list: T[], text: (x: T) => string) => list.reduce((a, b) => (text(b).length > text(a).length ? b : a))
const deal = (count: number) => Array.from({ length: count }, (_, team) => seated.filter((_, i) => i % count === team))
const things = { name: longer(pool, (c) => c.name).name, question: longer(pool, (c) => c.question).question, unit: longer(pool, (c) => c.unit).unit, metric: longer(pool, (c) => c.metric).metric }
const entries = pool.flatMap((c) => c.items)
const most = Math.max(...entries.map((i) => i.value))
const known1 = { ...longer(entries, (i) => i.name), value: most }
const hidden1 = { ...longer(entries, (i) => longer(i.name.split(/[ -]/), (w) => w)), value: most }
const duel: HoeherTieferView = {
  phase: 'pick', mode: 'alle', modes: ['alle', 'teams'], chosen: pool.map((c) => c.id), rounds: 20, teams: { lists: deal(2), free: [] }, fits: true, round: 12,
  category: things, left: known1, right: { name: hidden1.name },
  players: seated.map((id, i) => ({ id, team: null, score: (i * 5) % 12, picked: i % 2 === 0, pick: id === 'p1' ? 1 : null, speaker: false })),
  answer: null, scores: [], timer: { total: 15_000, left: 9000, running: true }, best: 14, record: false,
}
const shownDuel: Partial<HoeherTieferView> = { phase: 'reveal', right: hidden1, answer: -1, timer: null, players: duel.players.map((p, i) => ({ ...p, picked: i !== 4, pick: i === 4 ? null : i % 3 ? -1 : 1 })) }
const inTeams = (count: number, v: Partial<HoeherTieferView> = {}): Partial<HoeherTieferView> => ({
  ...v, mode: 'teams', scores: Array.from({ length: count }, (_, i) => ({ score: 3 + i, pick: v.phase === 'reveal' ? ([1, -1, null, -1] as const)[i]! : null })),
  players: (v.players ?? duel.players).map((p, i) => ({ ...p, team: i % count, speaker: i < count, pick: v.phase === 'reveal' || i % count === 1 % count ? p.pick : null })),
})
const higher = (part: Partial<HoeherTieferView>, you = 'p1') => hoeherTieferScreen({ ...duel, ...part }, table(you))
const alone = (part: Partial<HoeherTieferView>) => higher({ mode: 'solo', modes: ['solo'], timer: null, ...part, players: [{ id: 'p1', team: null, score: 13, picked: true, pick: part.phase === 'reveal' ? 1 : null, speaker: false }] })

// Gleiche Welle
const allWaves = waves.groups.flatMap((g) => g.topics)
const wave = (count: number, part: Partial<GleicheWelleView> = {}, you = 'p1') => {
  const lists = deal(Math.min(count, Math.floor(players.length / 2)))
  const v: GleicheWelleView = {
    phase: 'guess', turns: 6, setup: null, fits: true, teams: lists.map((ids, i) => ({ ids, score: [7, -4, 12, 0][i]!, used: (['risiko', 'zweite', 'schere'] as const).slice(0, i) })),
    lap: 4, playoff: false, team: 1, giver: 'p3', role: 'guesser', topic: longer(allWaves, (w) => w.name + w.low + w.high), number: null,
    clue: 'Oma nach drei Tassen Kaffee am Morgenxxx'.replace('drei', 'viel').replace('xxx', 'grau'), problem: null, marker: 7, confirmed: ['p5'], removed: [], joker: null, points: null, skipped: null, timer: { total: 90_000, left: 52_000, running: true },
    ...part,
  }
  return gleicheWelleScreen(v, table(you))
}
const giving: Partial<GleicheWelleView> = { phase: 'clue', giver: 'p1', role: 'giver', number: 8, clue: null, marker: null, confirmed: [], timer: { total: 60_000, left: 33_000, running: true } }

// Stadt Land Fluss: ten categories with the longest names.
const ten = fields.toSorted((a, b) => b.name.length - a.name.length).slice(0, 10)
const words = ['Schwäbisch Gmünd', 'Sachsen-Anhalt', 'Saale', '', 'Siebenschläfer', 'Schornsteinfegermeisterin aus Stuttgarts', 'Berlin', 'Spree', 'Spree', 'S']
const sheet: StadtLandFlussView = {
  phase: 'write', places: ten.map((c) => ({ id: c.id, by: 'p1' })), rounds: 5, limit: 120, fits: true, round: 3, letter: 'S',
  players: seated.map((id, i) => ({ id, score: 40 + i * 15, filled: i === 6 ? null : (i * 3) % 11 })),
  mine: words, stopper: null, timer: { total: 120_000, left: 64_000, running: true }, review: null, linking: null,
}
const states: Answer['state'][] = ['gut', 'gut', 'zweifel', 'leer', 'gut', 'gut', 'buchstabe', 'gut', 'gut', 'gut']
const judged: Partial<StadtLandFlussView> = {
  phase: 'review', timer: null, mine: null,
  review: { category: 0, answers: seated.map((id, i) => ({ id, text: words[i]!, state: states[i]!, doubts: [0, 1, 5, 0, 2, 0, 0, 0, 0, 1][i]!, needed: 5, mine: i === 2 || i === 4, linked: i === 0 || i === 4, points: states[i] !== 'gut' ? 0 : i > 6 && i < 9 ? 5 : 10 })) },
}
const words1 = (part: Partial<StadtLandFlussView>, you = 'p1') => stadtLandFlussScreen({ ...sheet, ...part }, table(you))
const someFields = (n: number, picked: number) => Array.from({ length: n }, (_, i) => (i < picked ? { id: ten[i]!.id, by: i % 3 === 2 ? null : seated[i % players.length]! } : null))

// Steilkurve: p0 directs. A question and answers as long as test/check-questions.mjs allows, and a usual one for "-reveal".
const usual = steep.questions.find((q) => q.id === 'steil-046')!
const longQuestion = { text: 'Welcher dieser deutschen Komponisten schrieb die Musik zu einem Ballett, das erst nach seinem Tod in Paris gezeigt wurde?', answers: ['Friedrich Wilhelm Graf von Bülow', 'Eingeschränktes Halteverbot ganz', 'Mit einer umgebauten Zeitkapsel', 'Attentat auf John F. Kennedy'] }
const jokers: Joker[] = ['halb', 'spion', 'risiko']
const climb: SteilkurveView = {
  phase: 'question', directorId: 'p0', mode: 'alle', modes: ['alle', 'teams'], setup: null, fits: true, number: 24, value: 12,
  question: /reveal|spy|half/.test(scene) ? { text: usual.question, answers: [usual.wrong[0]!, usual.answer, usual.wrong[1]!, usual.wrong[2]!] } : longQuestion, right: null,
  players: rivals.map((p, i) => ({ id: p.id, team: null, score: [104, 87, -12, 63, 63, 45, 0, 91, 38][i]!, used: jokers.slice(0, (i + 1) % 4), locked: i > 0 && i % 4 !== 3, pick: null, delta: null })),
  teams: [], average: false, joker: null, removed: [], asked: false,
}
const PICKS = [1, 1, 2, 1, 0, 1, 1, 3, 1]
const seenPicks = climb.players.map((p, i) => ({ ...p, pick: p.locked ? PICKS[i]! : null }))
const used = (kind: Joker, id = 'p1'): Partial<SteilkurveView> => ({ joker: { id, kind, n: 1 } })
const crews = (players: SteilkurveView['players']): Partial<SteilkurveView> => (rivals.length > 2
  ? { mode: 'teams', average: true, teams: [101.3, -14.7, 62.5, 100], players: players.map((p, i) => ({ ...p, team: i % 4 })) }
  : { mode: 'teams', teams: [104, 87], players: players.map((p, i) => ({ ...p, team: i })) })
const solvedClimb: Partial<SteilkurveView> = {
  phase: 'reveal', right: 1, ...used('risiko', 'p2'),
  players: climb.players.map((p, i) => ({ ...p, locked: i !== 3, pick: i === 3 ? null : PICKS[i]!, delta: i === 1 ? 24 : i !== 3 && PICKS[i] === 1 ? 12 : 0 })),
}
const steepen = (part: Partial<SteilkurveView>, you = 'p1') => steilkurveScreen({ ...climb, ...part }, table(you))
const gathering = (count: number, free: number): Partial<SteilkurveView> => ({
  phase: 'setup', mode: 'teams', number: 0, question: null, players: [], fits: !free,
  setup: { lists: Array.from({ length: Math.min(count, rivals.length) }, (_, team) => rivals.slice(free).filter((_, i) => i % count === team).map((p) => p.id)), free: rivals.slice(0, free).map((p) => p.id) },
})
const summit: Partial<SteilkurveView> = { phase: 'over', number: 30, question: null }

const home = (part: Partial<Parameters<typeof homeScreen>[0]> = {}) => homeScreen({
  profile: { name: 'Maximilian-Pauls', color: 4, figure: 1, mood: 1, extra: 6, token: '' }, code: 'P8FSWQ', busy: false, wrong: null, errorText: () => null,
  update: { version: '', percent: null, failed: false }, report: html`<button class="quiet">${icons.copy}<span>Diagnose kopieren</span></button>`, ...part,
})

const scenes: Record<string, () => ReturnType<typeof html>> = {
  'home': () => home(),
  'home-busy': () => home({ busy: true }),
  'home-error': () => home({ wrong: 'code', update: { version: '1.99.0', percent: null, failed: true }, errorText: (at) => at !== 'name' && html`<p class="error">Diese Lobby gibt es nicht. Prüfe den Code.</p>` }),
  'k-setup': () => steepen({ phase: 'setup', number: 0, question: null, players: [] }, 'p0'),
  'k-setup-guest': () => steepen({ phase: 'setup', number: 0, question: null, players: [] }),
  'k-teams': () => steepen(gathering(4, rivals.length > 2 ? 0 : 1), 'p0'),
  'k-teams-guest': () => steepen(gathering(3, 1)),
  'k-ask': () => steepen({}),
  'k-ask-teams': () => steepen(crews(climb.players)),
  'k-ask-mine': () => steepen({ players: climb.players.map((p, i) => (i ? p : { ...p, used: [], locked: true, pick: 2 })) }),
  'k-ask-director': () => steepen({ right: 1, asked: true, ...crews(seenPicks) }, 'p0'),
  'k-ask-watch': () => steepen({ players: climb.players.slice(1), ...used('halb', 'p2') }),
  'k-half': () => steepen({ ...used('halb'), removed: [0, 3] }),
  'k-spy': () => steepen({ ...used('spion'), players: seenPicks.map((p, i) => (i ? p : { ...p, used: ['spion'] })) }),
  'k-spy-hidden': () => steepen({ ...used('spion'), players: seenPicks.map((p, i) => (i ? p : { ...p, used: ['spion'] })) }),
  'k-flash': () => steepen(used('spion', rivals.length > 2 ? 'p3' : 'p2')),
  'k-adjust': () => steepen({ right: 1, ...crews(seenPicks) }, 'p0'),
  'k-adjust-reveal': () => steepen(solvedClimb, 'p0'),
  'k-reveal': () => steepen(solvedClimb),
  'k-reveal-teams': () => steepen({ ...solvedClimb, ...crews(solvedClimb.players!) }),
  'k-reveal-director': () => steepen({ ...solvedClimb, ...crews(solvedClimb.players!) }, 'p0'),
  'k-reveal-all': () => steepen({ ...solvedClimb, players: solvedClimb.players!.map((p) => ({ ...p, locked: true, pick: 1, delta: 12 })) }),
  'k-over': () => steepen(summit),
  'k-over-teams': () => steepen({ ...summit, ...crews(climb.players) }),
  'k-over-director': () => steepen({ ...summit, ...crews(climb.players) }, 'p0'),
  'w-setup': () => round({ phase: 'setup', players: [], me: null, called: null, ...said('willkommen') }),
  'w-setup-guest': () => round({ phase: 'setup', players: [], me: null, called: null, ...said('willkommen') }, 'p0'),
  'w-deal': () => round({ phase: 'deal', ...said('rollen'), ...myTurn('deal'), players: village.players.map((p, i) => ({ ...p, alive: true, done: i % 2 === 0 })) }),
  'w-asleep': () => round({}),
  'w-amor': () => round({ ...myTurn('amor', { max: 2, picks: ['p3', 'p1'], targets: players.map((p) => p.id) }), ...said('amor-wach') }),
  'w-paar': () => round({ ...myTurn('paar', { targets: [] }), me: { ...village.me!, lover: 'p3' }, ...said('paar-wach') }),
  'w-wolf': () => round({ ...myTurn('werwolf'), ...said('werwolf-wach.1') }),
  'w-pack': () => round({ ...myTurn('werwolf', { picks: ['p3'], targets: others.filter((id) => id !== 'p4'), pack: [{ id: 'p4', pick: 'p3' }, { id: 'p0', pick: 'p2' }] }), ...said('werwolf-erste') }),
  'w-hexe': () => round({ ...myTurn('hexe', { picks: ['p2'], hexe: { victim: 'p3', canHeal: true, heal: true, canPoison: true } }), ...said('hexe-erste') }),
  'w-hexe-empty': () => round({ ...myTurn('hexe', { targets: [], hexe: { victim: 'p1', canHeal: true, heal: false, canPoison: false } }), ...said('hexe-wach.2') }),
  'w-seherin': () => round({ ...myTurn('seherin', { picks: ['p3'] }), ...said('seherin-erste') }),
  'w-seherin-done': () => round({ ...myTurn('seherin', { picks: ['p3'], done: true }), me: { ...village.me!, seen: [{ id: 'p3', evil: true }] }, ...said('seherin-erste') }),
  'w-morning': () => round({ phase: 'morning', dead: ['p2', 'p3'], ...said('tote-2') }),
  'w-shot': () => round({ phase: 'shot', ...myTurn('shot', { max: 2, picks: ['p3'] }), shot: { id: 'p1', role: 'flugzeug', picks: [] }, ...said('flugzeug-start') }),
  'w-day': () => round({ ...day, me: { ...village.me!, rhyme: true } }, 'p0'),
  'w-day-host': () => round(day),
  'w-vote': () => round({ phase: 'vote', ...myTurn('vote', { picks: ['p3'] }), ...said('abstimmung.1'), players: village.players.map((p, i) => ({ ...p, done: p.alive && i % 2 === 1, voteless: i === 6, role: i === 6 ? 'depp' : null })) }),
  'w-result': () => round({ phase: 'result', loser: 'p3', ...said('ergebnis.1'), players: village.players.map((p, i) => ({ ...p, votes: p.alive ? (i * 3) % 5 : null })) }),
  'w-tie': () => round({ phase: 'result', tied: ['p1', 'p3', 'p4'], ...said('gleichstand'), players: village.players.map((p, i) => ({ ...p, votes: p.alive ? +(i < 5) : null })) }),
  'w-last': () => round({ phase: 'last', loser: 'p1', timer: clock(15, 4), ...said('letzte-worte') }),
  'w-dead': () => round({ players: known, me: { ...village.me!, alive: false }, log: chronicle }),
  'w-watch': () => round({ me: null }),
  'w-paused': () => round({ ...day, paused: true }),
  'w-over': () => round({ phase: 'over', players: known, winner: 'dorf', log: chronicle, ...said('sieg-dorf') }),
  'w-over-wolf': () => round({ phase: 'over', players: known, winner: 'wolf', log: chronicle, ...said('sieg-wolf') }, 'p0'),
  'h-setup': () => higher({ phase: 'setup', players: [], timer: null }),
  'h-setup-guest': () => higher({ phase: 'setup', players: [], timer: null, chosen: [pool[1]!.id] }, 'p0'),
  'h-setup-teams': () => higher({ phase: 'setup', mode: 'teams', players: [], timer: null, fits: false, teams: { lists: deal(4).map((l) => l.filter((id) => id !== 'p2')), free: ['p2'] } }),
  'h-setup-teams-guest': () => higher({ phase: 'setup', mode: 'teams', players: [], timer: null, fits: false, teams: { lists: [[], []], free: seated } }, 'p0'),
  'h-setup-solo': () => alone({ phase: 'setup' }),
  'h-pick': () => higher({}),
  'h-pick-guest': () => higher({}, 'p0'),
  'h-pick-watch': () => higher({ players: duel.players.filter((p) => p.id !== 'p1') }),
  'h-pick-teams': () => higher(inTeams(4)),
  'h-pick-solo': () => alone({}),
  'h-reveal': () => higher(shownDuel),
  'h-reveal-teams': () => higher(inTeams(2, shownDuel)),
  'h-reveal-solo': () => alone({ ...shownDuel, answer: 1, record: true }),
  'h-over': () => higher({ phase: 'over', category: null, left: null, right: null, timer: null }),
  'h-over-teams': () => higher({ ...inTeams(4), phase: 'over', category: null, left: null, right: null, timer: null }),
  'h-over-solo': () => alone({ phase: 'over', category: null, left: null, right: null, record: true }),
  'g-setup': () => wave(2, { phase: 'setup', teams: [], topic: null, timer: null, setup: { lists: deal(4), free: [] } }),
  'g-setup-guest': () => wave(2, { phase: 'setup', teams: [], topic: null, timer: null, fits: false, setup: { lists: [['p1'], []], free: seated.filter((id) => id !== 'p1') } }, 'p0'),
  'g-clue-giver': () => wave(2, { ...giving, problem: 'Zahlwörter von zwei bis zehn sind nicht erlaubt.' }),
  'g-clue-guesser': () => wave(3, { phase: 'clue', clue: null, marker: null, confirmed: [], timer: giving.timer! }),
  'g-guess': () => wave(2),
  'g-guess-3': () => wave(3, { joker: 'schere', removed: [2, 9] }),
  'g-guess-4': () => wave(4),
  'g-guess-other': () => wave(4, { role: 'other', number: 3, team: 2, giver: 'p2' }, 'p1'),
  'g-reveal': () => wave(2, { phase: 'reveal', number: 7, points: 6, joker: 'risiko', timer: null }),
  'g-reveal-miss': () => wave(4, { phase: 'reveal', number: 10, points: -2, marker: 1, timer: null }),
  'g-skip': () => wave(3, { phase: 'skip', skipped: 'leer', topic: null, clue: null, giver: null, marker: null, timer: null, confirmed: [] }),
  'g-over': () => wave(4, { phase: 'over', topic: null, timer: null, giver: null }),
  's-setup': () => words1({ phase: 'setup', places: someFields(6, 3), players: [], fits: false }),
  's-setup-10': () => words1({ phase: 'setup', places: someFields(10, 10), players: [] }),
  's-setup-guest': () => words1({ phase: 'setup', places: someFields(6, 6), players: [] }, 'p0'),
  's-search': () => words1({ phase: 'setup', places: someFields(6, 0), players: [], fits: false }),
  's-search-none': () => words1({ phase: 'setup', places: someFields(3, 0), players: [], fits: false }),
  's-draw': () => words1({ phase: 'draw', mine: null, timer: null }),
  's-write': () => words1({}),
  's-write-3': () => words1({ places: sheet.places.slice(0, 3), mine: ['Stuttgart', '', ''] }),
  's-write-full': () => words1({ mine: words.map((w) => w || 'Sahne') }),
  's-write-stopped': () => words1({ stopper: 'p3', timer: { total: 5000, left: 3000, running: true } }),
  's-write-mine': () => words1({ stopper: 'p1', mine: words.map((w) => w || 'Sahne'), timer: { total: 5000, left: 3000, running: true } }),
  's-write-watch': () => words1({ mine: null }, 'p0'),
  's-review': () => words1(judged),
  's-review-guest': () => words1(judged, 'p0'),
  's-review-link': () => words1({ ...judged, linking: 'p0' }),
  's-standings': () => words1({ phase: 'standings', timer: null, letter: null, mine: null }),
  's-over': () => words1({ phase: 'over', timer: null, letter: null, mine: null }),
  library: () => shelf(games.length),
  'library-12': () => shelf(12),
  setup: () => punktewandScreen(some, table('p0')),
  'setup-empty': () => punktewandScreen(picking, table('p0')),
  'setup-full-end': () => punktewandScreen(all, table('p0')),
  'setup-player': () => punktewandScreen(picking, table('p1')),
  'setup-player-some-end': () => punktewandScreen(some, table('p1')),
  'setup-player-full': () => punktewandScreen(all, table('p1')),
  'setup-search': () => punktewandScreen(some, table('p1')),
  'setup-search-none': () => punktewandScreen(some, table('p1')),
  color: () => colored({}),
  'color-tall': () => colored({}),
  'color-result-tall': () => colored({ ...seen, ...over, picks: compared(1) }),
  'color-start': () => colored({ mine: { value: null, locked: false }, locked: [] }),
  'color-locked': () => colored({ mine: { value: 0xed8b2b, locked: true } }),
  'color-knows': () => colored({ mine: null }),
  'color-director': () => colored({ mine: null, ...seen, live: rivals.slice(1).map((p, i) => ({ id: p.id, value: shades[i]! })) }, 'p0'),
  'color-director-tall': () => colored({ mine: null, ...seen, live: rivals.slice(1).map((p, i) => ({ id: p.id, value: shades[i]! })) }, 'p0'),
  'color-result': () => colored({ ...seen, ...over, picks: compared(1) }),
  'color-result-tie': () => colored({ ...seen, ...over, picks: compared(2) }, 'p0'),
  'color-result-none': () => colored({ ...seen, ...over, picks: [] }),
  picture: () => punktewandScreen({ ...wall, question: { ...pictured, buzzers: 'closed', buzzed: wall.turnId } }, table('p1')),
  'picture-buzz': () => punktewandScreen({ ...wall, question: { ...pictured, text: longestPicture, image: 'bild-101.webp' }, timer: ring }, table('p1')),
  'picture-solved': () => punktewandScreen({ ...wall, question: { ...pictured, text: 'Was stimmt an diesem Logo nicht?', image: 'bild-016.webp', buzzers: 'closed', answer: wideAnswer.answer, solvedBy: 'p2' } }, table('p1')),
  'picture-director': () => punktewandScreen({ ...wall, question: { ...pictured, buzzers: 'closed', buzzed: wall.turnId }, secret: wideAnswer }, table('p0')),
  'board-mixed': () => punktewandScreen(mixedWall, table('p1')),
  'ask-mixed': () => punktewandScreen({ ...mixedWall, question: { ...asked, category: 0 } }, table('p1')),
  'ask-mixed-director': () => punktewandScreen({ ...mixedWall, question: { ...asked, category: 2, buzzed: 'p2' }, secret: wallSecret }, table('p0')),
  adjust: () => punktewandScreen(wall, table('p0')),
  'back-asks': () => punktewandScreen(wall, table('p1')),
  'back-off': () => punktewandScreen(wall, table('p1')),
  'back-buzz': () => punktewandScreen({ ...wall, question: { ...asked, text: longText, lockedOut: ['p3'] }, timer: ring }, table('p1')),
  'back-shelf-asks': () => shelf(6),
  'back-shelf-off': () => shelf(6),
  ranking: () => punktewandScreen({ ...wall, phase: 'ranking' }, table('p1')),
  board: () => punktewandScreen(wall, table('p1')),
  'board-director': () => punktewandScreen(wall, table('p0')),
  'board-mine': () => punktewandScreen({ ...wall, turnId: 'p1' }, table('p1')),
  'ask-mine': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', buzzed: 'p1' } }, table('p1')),
  'ask-other': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', buzzed: wall.turnId } }, table('p1')),
  'ask-director': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', buzzed: wall.turnId }, secret: wallSecret }, table('p0')),
  'ask-offline': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', buzzed: 'p7' }, secret: wallSecret }, table('p0')),
  'home-invite': () => home(),
  'library-invite': () => shelf(7),
  'friends-empty': () => home(),
  settings: () => home(),
  ...Object.fromEntries(['friends-3', 'friends-30', 'friends-30-edit', 'friends-news', 'friends-3-tag', 'friends-hidden', 'friends-closed', 'friends-elsewhere', 'library-asks', 'settings-muted', 'settings-error'].map((s) => [s, () => shelf(7)])),
  roster: () => punktewandScreen(wall, table('p1')),
  'roster-turn': () => wackelkandidatScreen(wobble, table('p1')),
  'roster-library': () => shelf(6),
  buzz: () => punktewandScreen({ ...wall, question: asked, timer: ring }, table('p1')),
  'buzz-director': () => punktewandScreen({ ...wall, question: { ...asked, text: longText, lockedOut: ['p1'] }, timer: ring, secret: wallSecret }, table('p0')),
  'time-up': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', timeUp: true, answer: wallSecret.answer, lockedOut: ['p1'] } }, table('p1')),
  'question-director': () => punktewandScreen({ ...wall, question: { ...asked, text: longText, buzzed: 'p2', lockedOut: ['p1'] }, secret: wallSecret }, table('p0')),
  solved: () => punktewandScreen({ ...wall, question: { ...asked, text: longText, answer: wallSecret.answer, lockedOut: ['p1'] } }, table('p1')),
  turn: () => wackelkandidatScreen(wobble, table('p1')),
  'turn-mine': () => wackelkandidatScreen({ ...wobble, activeId: 'p1', timer: { total: 30_000, left: 4000, running: true }, question: { ...wobble.question!, text: 'Wie heißt das physikalische Gesetz, nach dem die Dehnung einer Feder proportional zur wirkenden Kraft ist, benannt nach einem Engländer?' } }, table('p1')),
  'turn-director': () => wackelkandidatScreen({ ...wobble, secret: wobbleSecret }, table('p0')),
  vote: () => wackelkandidatScreen({ ...voting, myVote: 'p2' }, table('p1')),
  'vote-director': () => wackelkandidatScreen(voting, table('p0')),
  'vote-runoff': () => wackelkandidatScreen({ ...voting, tied: ['p2', 'p3', 'p5'] }, table('p1')),
  'reveal-decide': () => wackelkandidatScreen({ ...revealed, tied: ['p2', 'p3'], mustDecide: true }, table('p0')),
  'hearts-adjust': () => wackelkandidatScreen(wobble, table('p0')),
  joker: () => wackelkandidatScreen({ ...wobble, activeId: 'p1', candidates: wobble.candidates.map((c, i) => (i === 1 ? { ...c, results: marks([true, false, true, true, false]) } : c)) }, table('p1')),
  answered: () => wackelkandidatScreen({ ...wobble, timer: null, question: { ...wobble.question!, answer: wobbleSecret.answer, ruled: true, passedBy: 'p1' } }, table('p1')),
  sudden: () => wackelkandidatScreen({ ...wobble, sudden: true, question: null, timer: null, candidates: wobble.candidates.map((c, i) => ({ ...c, results: [], hearts: i < 2 ? 1 : 0 })) }, table('p0')),
  winner: () => wackelkandidatScreen({ ...wobble, phase: 'over', activeId: null, question: null, timer: null, candidates: wobble.candidates.map((c, i) => ({ ...c, results: [], hearts: i === 2 ? 2 : 0 })) }, table('p1')),
  loss: () => wackelkandidatScreen({ ...(rivals.length > 2 ? revealed : { ...wobble, activeId: null }), heartLoss: { id: 'p2', hearts: 1 } }, table('p1')),
  reveal: () => wackelkandidatScreen(revealed, table('p1')),
}
// "wrong-5" opens the panel of the fifth player with three long questions, "wrong-all-5" with as many as jokers allow.
const [, many, seat] = /^wrong-(all-)?(\d)$/.exec(scene) ?? []
const inner = () => seat
  ? wackelkandidatScreen({ ...(rivals.length > 2 ? voting : wobble), candidates: voting.candidates.map((c, i) => (i === +seat - 1 ? { ...c, results: many ? wrong : wrong.slice(1, 4) } : c)) }, table('p1'))
  : scenes[scene]!()
const view = () => around(inner())
const repaint = () => paint(document.querySelector('#app')!, repaint)
render(document.querySelector('#app')!, view())
repaint()
Object.assign(window, { repaint, showBack: (state: keyof typeof BACK) => { back = state; render(document.querySelector('#app')!, view()); repaint() } })
if (seat) {
  const source = document.querySelectorAll<HTMLElement>('.markers')[+seat - 1]!
  document.querySelectorAll<HTMLElement>('.wrongs')[+seat - 1]!.showPopover({ source })
  // The clock redraws the page every second.
  render(document.querySelector('#app')!, view())
}
if (/^(friends|settings)/.test(scene)) {
  document.querySelector<HTMLElement>(`[popovertarget=${scene.split('-')[0]}]`)!.click()
  render(document.querySelector('#app')!, view())
}
if (scene.startsWith('roster')) {
  document.querySelector<HTMLElement>('[popovertarget=roster]')!.click()
  render(document.querySelector('#app')!, view())
}
// The list of columns, scrolled to its end in every window size.
if (scene.endsWith('-end')) {
  const toEnd = () => { const list = document.querySelector('.columns')!; list.scrollTop = list.scrollHeight }
  toEnd()
  addEventListener('resize', () => requestAnimationFrame(toEnd))
}
// So does the joker pop-up. In all other scenes it is already gone.
document.head.append(Object.assign(document.createElement('style'), { textContent: scene === 'k-flash' ? '.flash { animation-play-state: paused !important; animation-delay: -1s !important; }' : '.flash { display: none !important; }' }))
// The heart moment ends by itself. Hold it for the picture.
document.querySelector<HTMLElement>('.is-brief')?.style.setProperty('animation', 'none')

// Drawn stand-ins for webcam pictures: a person in front of an evening wall.
for (const [i, video] of document.querySelectorAll('video').entries()) {
  const c = document.createElement('canvas')
  c.width = 320
  c.height = 180
  const g = c.getContext('2d')!
  const hue = (i * 47) % 360
  const paint = () => {
    const wall = g.createLinearGradient(0, 0, 320, 180)
    wall.addColorStop(0, `hsl(${hue} 22% 46%)`)
    wall.addColorStop(1, `hsl(${hue} 25% 22%)`)
    g.fillStyle = wall
    g.fillRect(0, 0, 320, 180)
    g.fillStyle = `hsl(${(hue + 150) % 360} 30% 34%)`
    g.beginPath()
    g.ellipse(160, 190, 78, 66, 0, 0, 7)
    g.fill()
    g.fillStyle = `hsl(${22 + (i % 4) * 4} 42% ${72 - (i % 5) * 10}%)`
    g.beginPath()
    g.ellipse(160, 88, 34, 42, 0, 0, 7)
    g.fill()
    g.fillStyle = `hsl(25 35% ${14 + (i % 4) * 12}%)`
    g.beginPath()
    g.ellipse(160, 62, 38, 26, 0, Math.PI, 0)
    g.fill()
  }
  paint()
  setInterval(paint, 200)
  video.muted = true
  video.srcObject = c.captureStream(5)
  void video.play()
}
