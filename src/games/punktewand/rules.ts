import { shuffled } from '../game.ts'
import type { Running, Seats, Timer, UsedQuestions } from '../game.ts'
import { Clock, following, MODES, Teams, withoutDirector } from '../shared.ts'
import type { Mode, TeamsView } from '../shared.ts'
import { distance, fromHex, isColor, matchOf } from './color.ts'
import type { OwnQuestion, ReadyTask } from './own.ts'
import pictureBank from './pictures.json' with { type: 'json' }
import bank from './questions.json' with { type: 'json' }
import topicBank from './topics.json' with { type: 'json' }

const { topics } = topicBank

export const VALUES = [100, 200, 300, 400, 500]
/** How many the table picks. The column after them is always the colour game. */
export const CATEGORY_COUNT = 5
export const COLOR_NAME = 'Farbtreffer'
export const TEAM_MIN = 1
const BUZZ_MS = 5_000
const ANSWER_MS = 4_000
const COLOR_MS = 30_000

export interface Question {
  id: string
  value: number
  question: string
  answer: string
  accepted: string[]
  /** File in images/, or a random name for one of the host's own. It says nothing about the answer. */
  image?: string
}
/** A picture with one colour missing. Everyone colours it, the closest one gets the points. */
export interface ColorTask {
  id: string
  value: number
  name: string
  target: string
  /** The name its three pictures share. */
  file: string
  source: string
  measured: string
  /** In the installer. The others are only in the private folder of some hosts. */
  free: boolean
}
type Kind = 'picture' | 'color' | null
export interface Category {
  id: string
  name: string
  /** Where a topic's column comes from. A name like "Orte" says little without it. */
  topic?: string
  questions: Question[]
}

/** Everything the table can pick from: the mixed categories, the ones with pictures, then the columns of all topics. */
export const columns: Category[] = [...bank.categories, ...pictureBank.categories, ...topics.flatMap((t) => t.categories.map((c) => ({ ...c, topic: t.name })))]

const isPicture = (id: string) => pictureBank.categories.some((c) => c.id === id)

/** What one player may see. `secret` is only ever filled for the director. */
export interface PunktewandView {
  phase: 'setup' | 'board' | 'question' | 'color' | 'ranking'
  directorId: string | null
  /** Whose turn it is: they choose a tile and answer first. Null when nobody can. */
  turnId: string | null
  /** Only during setup: the places to fill, and the ids of columns where a value has no unasked question left. */
  setup: { places: (Place | null)[]; played: string[] } | null
  mode: Mode
  modes: readonly Mode[]
  /** Only during a setup with teams. */
  teams: TeamsView | null
  /** Every online player has a team and every team has somebody. Always true without teams. */
  fits: boolean
  /** One score per team, empty without teams. */
  teamScores: number[]
  /** `topic` is null for mixed categories. */
  categories: { name: string; topic: string | null; kind: Kind; open: boolean[] }[]
  /** `team` is only there in a running game with teams. */
  scores: { id: string; team?: number; score: number }[]
  question: {
    category: number
    value: number
    text: string
    image: string | null
    /** Filled for everyone once the director reveals it. */
    answer: string | null
    /** Closed while the turn player answers, who is `buzzed` from the start. */
    buzzers: 'closed' | 'open'
    buzzed: string | null
    lockedOut: string[]
    solvedBy: string | null
    /** Nobody buzzed in time, so the answer shows and the wall comes back by itself. */
    timeUp: boolean
  } | null
  color: {
    category: number
    value: number
    /** Random names of what the host sent. The full picture only comes once the round is over. */
    pictures: { grey: string; mask: string; full: string | null }
    size: [number, number]
    /** Who has decided. Only the director knows on what. */
    locked: string[]
    /** This player's own pick. Null for whoever does not take part: the director, and who already saw the colour. */
    mine: { value: number | null; locked: boolean } | null
    /** What everyone has mixed so far, only for the director. */
    live: { id: string; value: number }[] | null
    /** Only for the director, and for everyone once the round is over. */
    name: string | null
    target: string | null
    measured: string | null
    /** After the round, the closest first. */
    picks: { id: string; value: number; match: number; won: boolean }[] | null
  } | null
  /** Runs while the buzzers are open, or while everyone picks a colour. */
  timer: Timer | null
  canUndo: boolean
  secret: { answer: string; accepted: string[] } | null
}

/** A column in one of the places. `by` is null when it was drawn, or when that person was removed. */
export interface Place {
  id: string
  by: string | null
}

interface Open {
  source: Question
  category: number
  revealed: boolean
  buzzers: 'closed' | 'open'
  buzzed: string | null
  lockedOut: string[]
  solvedBy: string | null
  timeUp: boolean
}

interface Round {
  task: ReadyTask
  /** New in every round, so nobody recognises a picture they had before. */
  names: { grey: string; mask: string; full: string }
  category: number
  picks: Map<string, { value: number; locked: boolean }>
  /** Who directed while the round was open, and so knows the colour. */
  knows: Set<string>
  /** Who was closest, once the round is over. */
  winners: string[] | null
}

interface Ruling {
  playerIds: string[]
  /** The teams that got the points too, each of them once. */
  teams: number[]
  points: number
  /** What was ruled on, with the buzzers as they were before. */
  of: { question: Open; buzzers: Open['buzzers'] } | { round: Round }
}

export class Punktewand implements Running {
  private phase: PunktewandView['phase'] = 'setup'
  private places: (Place | null)[] = Array(CATEGORY_COUNT).fill(null)
  private wall: { name: string; topic: string | null; kind: Kind; cells: (Question | ReadyTask | null)[] }[] = []
  /** Players without an entry have 0 points, so latecomers can simply join in. */
  private scores = new Map<string, number>()
  private mode: Mode = 'alle'
  private picked = new Teams()
  /** Who plays for which team, also of those who left. Empty without teams. */
  private teamOf = new Map<string, number>()
  private teamScores: number[] = []
  /** Whose turn it was last in each team. */
  private lastOf: (string | null)[] = []
  /** The team whose turn it is. */
  private turnTeam: number | null = null
  private question: Open | null = null
  private round: Round | null = null
  private rulings: Ruling[] = []
  private used: UsedQuestions
  private turnId: string | null = null
  /** Everyone in seat order while the turn player was last at the table, so a removed one still has a place in it. */
  private order: string[] = []
  private seats: Seats
  private clock: Clock
  /** What the clock is running for. */
  private wait: 'buzz' | 'answer' | 'color' | null = null

  /** Like the shared list, with the host's own pictures in it. */
  private columns: Category[]
  /** The colour tasks whose pictures this host has. */
  private tasks: ReadyTask[]

  constructor(used: UsedQuestions, seats: Seats, changed: () => void, own: OwnQuestion[] = [], tasks: ReadyTask[] = []) {
    this.tasks = tasks
    this.columns = columns.map((c) => ({ ...c, questions: [...own.filter((q) => q.category === c.id), ...c.questions] }))
    this.used = used
    this.seats = seats
    this.clock = new Clock(changed)
  }

  view(id: string, seats: Seats): PunktewandView {
    this.settle(seats)
    const { directorId, ids } = seats
    const { question: q, round } = this
    return {
      phase: this.phase,
      directorId,
      turnId: this.turnId,
      setup:
        this.phase === 'setup'
          ? { places: this.places, played: this.columns.filter((c) => !this.isFresh(c)).map((c) => c.id) }
          : null,
      mode: this.mode,
      modes: MODES,
      teams: this.phase === 'setup' && this.mode === 'teams' ? this.picked.view(withoutDirector(seats).ids) : null,
      fits: this.fits(),
      teamScores: this.teamScores,
      categories: this.wall.map((c) => ({ name: c.name, topic: c.topic, kind: c.kind, open: c.cells.map((x) => x !== null) })),
      scores: ids.filter((x) => x !== directorId).map((x) => ({ id: x, ...(this.teamOf.has(x) && { team: this.teamOf.get(x)! }), score: this.scores.get(x) ?? 0 })),
      question: q && {
        category: q.category,
        value: q.source.value,
        text: q.source.question,
        image: q.source.image ?? null,
        answer: q.revealed ? q.source.answer : null,
        buzzers: q.buzzers,
        buzzed: q.buzzed,
        lockedOut: this.teamScores.length ? ids.filter((x) => x !== directorId && this.isLocked(q, x)) : q.lockedOut,
        solvedBy: q.solvedBy,
        timeUp: q.timeUp,
      },
      color: round && this.colorView(round, id, seats),
      timer: this.clock.timer,
      canUndo: this.rulings.length > 0,
      secret: q && id === directorId ? { answer: q.source.answer, accepted: q.source.accepted } : null,
    }
  }

  private colorView({ task, names, category, picks, knows, winners }: Round, id: string, { directorId, ids }: Seats): PunktewandView['color'] {
    const own = picks.get(id)
    const target = fromHex(task.target)
    const shown = winners !== null || id === directorId
    return {
      category,
      value: task.value,
      pictures: { ...names, full: winners && names.full },
      size: task.size,
      locked: ids.filter((x) => picks.get(x)?.locked),
      mine: knows.has(id) ? null : { value: own?.value ?? null, locked: own?.locked ?? false },
      live: id === directorId && !winners ? [...picks].map(([x, { value }]) => ({ id: x, value })) : null,
      name: shown ? task.name : null,
      target: shown ? task.target : null,
      measured: shown ? task.measured : null,
      picks: winners && [...picks]
        .filter(([x]) => ids.includes(x))
        .map(([x, { value }]) => ({ id: x, value, far: distance(value, target), won: winners.includes(x) }))
        .sort((a, b) => a.far - b.far)
        .map(({ far, ...pick }) => ({ ...pick, match: matchOf(far) })),
    }
  }

  pictures() {
    if (this.round) {
      const { task, names, winners } = this.round
      return (['grey', 'mask', ...(winners ? ['full' as const] : [])] as const).map((x) => ({ name: names[x], data: task[x] }))
    }
    const source = this.question?.source
    return source && 'data' in source ? [{ name: source.image!, data: (source as OwnQuestion).data }] : []
  }

  act(id: string, raw: unknown, seats: Seats): boolean | 'director' {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (m.a === 'buzz') return id !== seats.directorId && seats.ids.includes(id) && this.buzz(id)
    if (m.a === 'pick') return this.phase === 'setup' && this.pick(id, m.id)
    if (m.a === 'unpick') return this.phase === 'setup' && this.unpick(id, m.id, id === seats.directorId)
    if (m.a === 'color' || m.a === 'lock') return id !== seats.directorId && seats.ids.includes(id) && this.choose(id, m.value, m.a === 'lock')
    if (this.phase === 'setup' && this.mode === 'teams' && this.picked.act(id, m, withoutDirector(seats))) return true
    if (id !== seats.directorId) return false
    const { question: q, round } = this
    switch (m.a) {
      case 'mode': {
        const mode = MODES.find((x) => x === m.id)
        if (this.phase !== 'setup' || !mode || mode === this.mode) return false
        this.mode = mode
        return true
      }
      case 'shuffle':
        return this.phase === 'setup' && this.shuffle()
      case 'begin':
        return this.phase === 'setup' && this.begin()
      case 'open':
        return this.phase === 'board' && this.open(m.category, m.value)
      case 'buzzers':
        // Only for a turn player who lost the connection. Otherwise the ruling opens them.
        if (!q?.buzzed || q.buzzers === 'open' || seats.online.includes(q.buzzed)) return false
        q.buzzed = null
        q.buzzers = 'open'
        return true
      case 'right':
      case 'wrong':
        return !!q?.buzzed && this.rule(q, q.buzzed, m.a === 'right')
      case 'reveal':
        if (round && !round.winners) return this.finish(round)
        if (!q || q.revealed) return false
        q.revealed = true
        q.buzzed = null
        q.buzzers = 'closed'
        return true
      // Skipping gives up on an unanswered question, closing leaves a finished one. Both use up the tile.
      case 'skip':
        return !!(q ? !isDone(q) : round && !round.winners) && this.close(seats)
      case 'close':
        return !!(q ? isDone(q) : round?.winners) && this.close(seats)
      case 'score': {
        const { id: who, delta } = m
        if (this.phase === 'setup' || typeof who !== 'string' || who === seats.directorId || !seats.ids.includes(who)) return false
        if (delta !== 100 && delta !== -100) return false
        this.add([who], this.teamsOf([who]), delta)
        return true
      }
      case 'undo':
        return this.undo()
      case 'end':
        if (this.phase === 'setup' || this.phase === 'ranking') return false
        if (q || round) this.close(seats)
        this.phase = 'ranking'
        return true
      case 'resume':
        if (this.phase !== 'ranking' || this.isPlayed()) return false
        this.phase = 'board'
        return true
      default:
        return false
    }
  }

  /** The director is gone. Once someone directs again, settle() starts the interrupted wait over. */
  pause() {
    this.clock.stop()
    this.wait = null
  }

  stop() {
    this.clock.stop()
  }

  /** A player who was removed or became director must not hold up the game, nor one who is offline on the board. */
  private settle(seats: Seats) {
    this.seats = seats
    const q = this.question
    if (this.teamScores.length) for (const id of withoutDirector(seats).ids) if (!this.teamOf.has(id)) this.teamOf.set(id, this.smallest())
    this.places = this.places.map((p) => (p?.by && !seats.ids.includes(p.by) ? { ...p, by: null } : p))
    const plays = (id: string | null) => id !== null && id !== seats.directorId && seats.ids.includes(id)
    if (q && !isDone(q) && !plays(q.buzzed)) {
      q.buzzed = null
      q.buzzers = 'open'
    }
    const { round } = this
    if (round && !round.winners) {
      if (seats.directorId) round.knows.add(seats.directorId)
      for (const id of round.picks.keys()) if (!seats.ids.includes(id) || round.knows.has(id)) round.picks.delete(id)
      const deciding = seats.online.filter((id) => !round.knows.has(id))
      if (seats.online.includes(seats.directorId!) && deciding.length && deciding.every((id) => round.picks.get(id)?.locked)) this.finish(round)
    }
    if (this.phase === 'board' && !(plays(this.turnId) && seats.online.includes(this.turnId!))) this.advance(seats, true)
    if (this.turnId && seats.ids.includes(this.turnId)) this.order = seats.ids
    this.runClock()
  }

  /** Every change is followed by a view, so the clock only has to follow the state. */
  private runClock() {
    const { question: q, round, seats } = this
    const wait =
      !seats.online.includes(seats.directorId!) ? null
      : round && !round.winners ? 'color'
      : !q ? null
      : q.timeUp ? 'answer'
      : !isDone(q) && q.buzzers === 'open' && !q.buzzed ? 'buzz'
      : null
    if (wait === this.wait) return
    this.pause()
    this.wait = wait
    if (wait === 'buzz') this.clock.start(BUZZ_MS, () => Object.assign(q!, { revealed: true, timeUp: true, buzzers: 'closed' }))
    if (wait === 'color') this.clock.start(COLOR_MS, () => this.finish(round!))
    if (wait === 'answer') this.clock.start(ANSWER_MS, () => this.close(this.seats), false)
  }

  /** The next connected player in seat order, at the start a random one. Stays if there is nobody else. `same` leaves the turn with the team. */
  private advance({ directorId, ids, online }: Seats, same = false) {
    if (this.teamScores.length) return this.advanceTeams(same)
    const at = this.order.indexOf(this.turnId!) + 1
    const next = this.turnId ? [...this.order.slice(at), ...this.order.slice(0, at), ...ids] : shuffled(ids)
    this.turnId = next.find((id) => id !== directorId && online.includes(id)) ?? (ids.includes(this.turnId!) ? this.turnId : null)
  }

  private advanceTeams(same: boolean) {
    const { ids, online } = withoutDirector(this.seats)
    const count = this.teamScores.length
    const first = this.turnTeam === null ? Math.floor(Math.random() * count) : this.turnTeam + (same ? 0 : 1)
    for (let i = 0; i < count; i++) {
      const team = (first + i) % count
      // In the order in which they got their team, so somebody who left still has a place in it.
      const members = [...this.teamOf].filter(([, x]) => x === team).map(([id]) => id)
      const next = following(members, this.lastOf[team]!, (id) => online.includes(id))
      if (!next) continue
      this.turnTeam = team
      this.turnId = this.lastOf[team] = next
      return
    }
    if (!ids.includes(this.turnId!)) this.turnId = null
  }

  /** The team with the fewest people who are at the table. */
  private smallest() {
    const sizes = this.teamScores.map((_, team) => withoutDirector(this.seats).ids.filter((id) => this.teamOf.get(id) === team).length)
    return sizes.indexOf(Math.min(...sizes))
  }

  private fits = () => this.mode === 'alle' || this.picked.fits(withoutDirector(this.seats).online, TEAM_MIN)
  private teamsOf = (ids: string[]) => [...new Set(ids.flatMap((id) => this.teamOf.get(id) ?? []))]
  /** One wrong answer locks the whole team. */
  private isLocked = (q: Open, id: string) => q.lockedOut.some((x) => x === id || (this.teamOf.has(x) && this.teamOf.get(x) === this.teamOf.get(id)))
  private isFresh = (c: Category) => VALUES.every((v) => c.questions.some((q) => q.value === v && !this.used.has(q.id)))
  private isPlayed = () => this.wall.every((c) => c.cells.every((x) => !x))
  private add(ids: string[], teams: number[], points: number) {
    for (const id of ids) this.scores.set(id, (this.scores.get(id) ?? 0) + points)
    for (const team of teams) this.teamScores[team]! += points
  }

  /** Only adds, so two people who click the same column at once do not cancel each other out. */
  private pick(by: string, id: unknown) {
    const column = this.columns.find((c) => c.id === id)
    const free = this.places.indexOf(null)
    if (!column || free < 0 || !this.isFresh(column) || this.places.some((p) => p?.id === id)) return false
    this.places[free] = { id: column.id, by }
    return true
  }

  private unpick(who: string, id: unknown, any: boolean) {
    const at = this.places.findIndex((p) => p !== null && p.id === id && (any || p.by === null || p.by === who))
    if (at < 0) return false
    this.places[at] = null
    return true
  }

  /** Keeps what people picked and draws the other places again. */
  private shuffle() {
    const kept = this.places.map((p) => (p?.by ? p : null))
    const pool = shuffled(this.columns.filter((c) => this.isFresh(c) && !kept.some((p) => p?.id === c.id)))
    this.places = kept.map((p) => {
      const drawn = p ? undefined : pool.pop()
      return drawn ? { id: drawn.id, by: null } : p
    })
    return true
  }

  private begin() {
    if (this.places.includes(null) || !this.fits()) return false
    if (this.mode === 'teams') {
      const { lists } = this.picked.view(withoutDirector(this.seats).ids)
      this.teamScores = lists.map(() => 0)
      this.lastOf = lists.map(() => null)
      // In seat order, which is the order of the turns.
      for (const id of this.seats.ids) {
        const team = lists.findIndex((list) => list.includes(id))
        if (team >= 0) this.teamOf.set(id, team)
      }
    }
    this.build(this.places.map((p) => this.columns.find((c) => c.id === p!.id)!))
    return true
  }

  private build(picked: Category[]) {
    const unused = <T extends Question | ReadyTask>(list: T[], v: number) => {
      const left = shuffled(list.filter((q) => q.value === v && !this.used.has(q.id)))
      return left.find((q) => ('free' in q ? !q.free : 'data' in q)) ?? left[0]
    }
    this.wall = picked.map((c) => ({
      name: c.name,
      topic: c.topic ?? null,
      kind: isPicture(c.id) ? 'picture' : null,
      cells: VALUES.map((v) => unused(c.questions, v) ?? null),
    }))
    // This column can not be swapped for a fresh one, so it starts over with what was played longest ago.
    const oldest = (v: number) => this.used.order().flatMap((id) => this.tasks.find((t) => t.id === id && t.value === v) ?? [])[0]
    this.wall.push({ name: COLOR_NAME, topic: null, kind: 'color', cells: VALUES.map((v) => unused(this.tasks, v) ?? oldest(v) ?? null) })
    this.phase = 'board'
  }

  private open(category: unknown, value: unknown) {
    // Checked first: a key like 'length' would find something that is not a column.
    if (!Number.isInteger(category)) return false
    const column = this.wall[category as number]
    const row = VALUES.indexOf(value as number)
    const source = column?.cells[row]
    if (!column || !source) return false
    column.cells[row] = null
    this.used.add(source.id)
    if ('target' in source) {
      const names = { grey: crypto.randomUUID(), mask: crypto.randomUUID(), full: crypto.randomUUID() }
      this.round = { task: source, names, category: category as number, picks: new Map(), knows: new Set(), winners: null }
      this.phase = 'color'
      return true
    }
    this.question = {
      source, category: category as number, revealed: false, buzzers: 'closed', buzzed: this.turnId, lockedOut: [], solvedBy: null, timeUp: false,
    }
    this.phase = 'question'
    return true
  }

  private buzz(id: string) {
    const q = this.question
    if (!q || q.buzzers !== 'open' || q.buzzed || this.isLocked(q, id)) return false
    q.buzzed = id
    return true
  }

  /** A colour someone tries out. Only the director sees it, the others learn who has locked. */
  private choose(id: string, value: unknown, locked: boolean) {
    const { round } = this
    if (!round || round.winners || round.knows.has(id) || round.picks.get(id)?.locked || !isColor(value)) return false
    round.picks.set(id, { value, locked })
    return locked || 'director'
  }

  /** The last colours count, locked or not. */
  private finish(round: Round) {
    const target = fromHex(round.task.target)
    const far = [...round.picks].map(([id, { value }]) => ({ id, d: distance(value, target) }))
    const best = Math.min(...far.map((x) => x.d))
    round.winners = far.filter((x) => x.d === best).map((x) => x.id)
    if (round.winners.length) this.award(round.winners, round.task.value, { round })
    return true
  }

  private award(playerIds: string[], points: number, of: Ruling['of']) {
    const teams = this.teamsOf(playerIds)
    this.rulings.push({ playerIds, teams, points, of })
    this.add(playerIds, teams, points)
  }

  private rule(q: Open, playerId: string, right: boolean) {
    this.award([playerId], right ? q.source.value : -q.source.value / 2, { question: q, buzzers: q.buzzers })
    q.buzzed = null
    if (right) {
      q.solvedBy = playerId
      q.buzzers = 'closed'
    } else {
      q.lockedOut.push(playerId)
      q.buzzers = 'open'
    }
    return true
  }

  private undo() {
    const last = this.rulings.pop()
    if (!last) return false
    this.add(last.playerIds, last.teams, -last.points)
    if ('round' in last.of) {
      last.of.round.winners = []
      return true
    }
    const q = this.question
    // Buzzers that stay open get their full time again.
    if (this.wait === 'buzz') this.pause()
    // The question is still open: the same player is up for a new ruling. Otherwise only the points go back.
    if (q === last.of.question && !q.revealed) {
      q.solvedBy = null
      const [playerId] = last.playerIds
      q.lockedOut = q.lockedOut.filter((x) => x !== playerId)
      q.buzzers = last.of.buzzers
      q.buzzed = playerId!
    }
    return true
  }

  private close(seats: Seats) {
    this.question = null
    this.round = null
    this.advance(seats)
    this.phase = this.isPlayed() ? 'ranking' : 'board'
    return true
  }
}

const isDone = (q: Open) => q.revealed || q.solvedBy !== null
