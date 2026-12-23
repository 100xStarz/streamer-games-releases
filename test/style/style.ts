// Renders the real game screens with sample data. Open with #<scene>,<people>[,<number of a topic>].
import '@fontsource-variable/anybody/standard.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '../../src/style.css'
import '../../src/ui/game.css'
import '../../src/games/werwoelfe/screen.css'
import { punktewandScreen } from '../../src/games/punktewand/screen.ts'
import walls from '../../src/games/punktewand/topics.json' with { type: 'json' }
import wackel from '../../src/games/wackelkandidat/questions.json' with { type: 'json' }
import { columns } from '../../src/games/punktewand/rules.ts'
import type { PunktewandView } from '../../src/games/punktewand/rules.ts'
import { wackelkandidatScreen } from '../../src/games/wackelkandidat/screen.ts'
import type { Candidate, WackelkandidatView } from '../../src/games/wackelkandidat/rules.ts'
import { werwoelfeScreen } from '../../src/games/werwoelfe/screen.ts'
import type { Entry, Role, WerwoelfeView } from '../../src/games/werwoelfe/rules.ts'
import { games } from '../../src/games/registry.ts'
import { LOOK } from '../../src/net/protocol.ts'
import type { PlayerView } from '../../src/net/protocol.ts'
import { html, render } from '../../src/ui/dom.ts'
import { icons, logo } from '../../src/ui/icons.ts'
import { library, topicWall } from '../../src/ui/library.ts'
import { roster } from '../../src/ui/table.ts'
import type { Table } from '../../src/ui/table.ts'

const [scene = 'board', people = '10', topicNo] = location.hash.slice(1).split(',')
const names = ['Dörte', 'Annegret', 'Björn', 'Maximilian-Paul', 'Cemal', 'Emil', 'Frauke', 'Heidi', 'Ingo', 'Jörg']
const players: PlayerView[] = names.slice(0, Number(people)).map((name, i) => ({
  id: `p${i}`, name, color: i, figure: i % LOOK.figure, mood: [0, 1, 2, 0, 5, 3, 4, 1, 0, 2][i]!, extra: [4, 1, 0, 6, 3, 8, 0, 5, 2, 7][i]!, peerId: '', cam: i % 3 !== 2, connected: i !== 7,
}))
const rivals = players.slice(1)

const table = (you: string): Table => ({
  you,
  players,
  isHost: you === 'p1',
  adjusting: ['adjust', 'hearts-adjust', 'joker'].includes(scene),
  age: 0,
  voice: scene !== 'w-day-host',
  live: (p) => p.cam && p.connected,
  tools: html`<div class="tools"><button class="quiet">${icons.cam}<span>Kamera an</span></button>${you === 'p1' && roster(players, you, 'p2')}<button class="quiet">${icons.leave}<span>${you === 'p1' ? 'Wirklich für alle?' : 'Verlassen'}</span></button></div>`,
})

const wall: PunktewandView = {
  phase: 'board', directorId: 'p0', turnId: rivals.length > 2 ? 'p3' : 'p2', topic: null, setup: null, canUndo: true,
  categories: (topicNo ? walls.topics[+topicNo]!.categories.map((c) => c.name) : ['Minecraft', 'Retro-Spiele', 'Internetkultur', 'Counter-Strike', 'Erdkunde', 'Essen & Trinken']).map((name, i) => ({
    name,
    topic: null,
    open: [i % 2 === 0, i !== 3, i < 4, true, i !== 1],
  })),
  scores: rivals.map((p, i) => ({ id: p.id, score: [700, -200, 1100, 0, 400, 300, -500, 900, 100][i]! })),
  question: null,
  secret: null,
}
const asked: PunktewandView['question'] = {
  category: 4, value: 300, text: 'Welcher Fluss fließt durch Wien, Budapest und Belgrad?',
  answer: null, buzzers: 'open', buzzed: null, lockedOut: [], solvedBy: null,
}
const longest = (all: { answer: string; accepted: string[] }[]) => all.reduce((a, b) => (b.answer.length + b.accepted.join().length > a.answer.length + a.accepted.join().length ? b : a))
const wallSecret = longest(columns.flatMap((c) => c.questions))
const wobbleSecret = longest(wackel.questions)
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
  setup: { places: Array(6).fill(null), played: columns.filter((_, i) => i % 23 === 7).map((c) => c.id) },
}
// The longest names, a mixed category, a drawn one and the longest player name.
const [strafen, snacks] = ['t-sagen-unterwelt-strafen', 't-2000er-suesses-snacks']
const places = [{ id: strafen, by: 'p1' }, { id: 'essen', by: 'p2' }, { id: snacks, by: rivals.length > 2 ? 'p3' : 'p2' }, { id: 't-weihnachten-lieder', by: null }, { id: 't-zelda-figuren', by: 'p0' }, { id: 't-disney-prinzessinnen', by: null }]
const some: PunktewandView = { ...picking, setup: { ...picking.setup!, places: places.map((p, i) => (i === 1 || i === 4 ? null : p)) } }
const all: PunktewandView = { ...picking, setup: { ...picking.setup!, places } }
const mixedWall: PunktewandView = {
  ...wall,
  categories: places.map(({ id }, i) => { const c = columns.find((x) => x.id === id)!; return { name: c.name, topic: c.topic ?? null, open: wall.categories[i]!.open } }),
}

// Some of them partly played.
const topics = [{ id: 'mix', name: 'Gemischt', group: '', left: 4300, total: 5610 }, ...walls.topics.map((t, i) => ({ id: t.id, name: t.name, group: t.group, left: i % 9 === 4 ? 0 : i % 9 === 7 ? 12 : 90, total: 90 }))]

// Sample entries only: they show that the wall of covers holds more games.
const page = (content: unknown) => html`<main class="library" data-key="library"><header><div class="wordmark">${logo}<span>Streamer Games</span></div>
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

const scenes: Record<string, () => ReturnType<typeof html>> = {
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
  library: () => shelf(3),
  'library-12': () => shelf(12),
  topics: () => page(topicWall(topics, 't-minecraft', players)),
  setup: () => punktewandScreen(some, table('p0')),
  'setup-empty': () => punktewandScreen(picking, table('p0')),
  'setup-full-end': () => punktewandScreen(all, table('p0')),
  'setup-player': () => punktewandScreen(picking, table('p1')),
  'setup-player-some-end': () => punktewandScreen(some, table('p1')),
  'setup-player-full': () => punktewandScreen(all, table('p1')),
  'board-mixed': () => punktewandScreen(mixedWall, table('p1')),
  'ask-mixed': () => punktewandScreen({ ...mixedWall, question: { ...asked, category: 0 } }, table('p1')),
  'ask-mixed-director': () => punktewandScreen({ ...mixedWall, question: { ...asked, category: 2, buzzed: 'p2' }, secret: wallSecret }, table('p0')),
  adjust: () => punktewandScreen({ ...wall, topic: 'League of Legends' }, table('p0')),
  ranking: () => punktewandScreen({ ...wall, phase: 'ranking' }, table('p1')),
  board: () => punktewandScreen(wall, table('p1')),
  'board-director': () => punktewandScreen(wall, table('p0')),
  'board-mine': () => punktewandScreen({ ...wall, turnId: 'p1' }, table('p1')),
  'ask-mine': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', buzzed: 'p1' } }, table('p1')),
  'ask-other': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', buzzed: wall.turnId } }, table('p1')),
  'ask-director': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', buzzed: wall.turnId }, secret: wallSecret }, table('p0')),
  'ask-offline': () => punktewandScreen({ ...wall, question: { ...asked, buzzers: 'closed', buzzed: 'p7' }, secret: wallSecret }, table('p0')),
  roster: () => punktewandScreen(wall, table('p1')),
  'roster-turn': () => wackelkandidatScreen(wobble, table('p1')),
  'roster-library': () => shelf(3),
  buzz: () => punktewandScreen({ ...wall, question: asked }, table('p1')),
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
const view = () => seat
  ? wackelkandidatScreen({ ...(rivals.length > 2 ? voting : wobble), candidates: voting.candidates.map((c, i) => (i === +seat - 1 ? { ...c, results: many ? wrong : wrong.slice(1, 4) } : c)) }, table('p1'))
  : scenes[scene]!()
render(document.querySelector('#app')!, view())
if (seat) {
  const source = document.querySelectorAll<HTMLElement>('.markers')[+seat - 1]!
  document.querySelectorAll<HTMLElement>('.wrongs')[+seat - 1]!.showPopover({ source })
  // The clock redraws the page every second.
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
