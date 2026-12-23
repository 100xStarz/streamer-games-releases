import { shuffled } from '../game.ts'
import type { Running, Seats, Timer, Topic, UsedQuestions } from '../game.ts'
import { Clock } from '../shared.ts'
import bank from './questions.json' with { type: 'json' }
import topicBank from './topics.json' with { type: 'json' }

const { topics } = topicBank

export const VALUES = [100, 200, 300, 400, 500]
export const CATEGORY_COUNT = 6
const BUZZ_MS = 5_000
const ANSWER_MS = 4_000

export interface Question {
  id: string
  value: number
  question: string
  answer: string
  accepted: string[]
}
export interface Category {
  id: string
  name: string
  /** Where a topic's column comes from. A name like "Orte" says little without it. */
  topic?: string
  questions: Question[]
}

/** Everything "Gemischt" offers: the mixed categories, then the columns of all topics. */
export const columns: Category[] = [...bank.categories, ...topics.flatMap((t) => t.categories.map((c) => ({ ...c, topic: t.name })))]

/** In "Gemischt" the table picks six columns. Every other topic is one whole wall. */
export const punktewandTopics = (used: UsedQuestions): Topic[] =>
  [{ id: 'mix', name: 'Gemischt', group: '', categories: columns }, ...topics].map(({ id, name, group, categories }) => {
    const all = categories.flatMap((c) => c.questions)
    return { id, name, group, left: all.filter((q) => !used.has(q.id)).length, total: all.length }
  })

/** What one player may see. `secret` is only ever filled for the director. */
export interface PunktewandView {
  phase: 'setup' | 'board' | 'question' | 'ranking'
  directorId: string | null
  /** Whose turn it is: they choose a tile and answer first. Null when nobody can. */
  turnId: string | null
  /** Name of the chosen topic, null for a mixed wall. */
  topic: string | null
  /** Only during setup: the six places, and the ids of columns where a value has no unasked question left. */
  setup: { places: (Place | null)[]; played: string[] } | null
  /** `topic` is null for mixed categories, and in a game about a single topic. */
  categories: { name: string; topic: string | null; open: boolean[] }[]
  scores: { id: string; score: number }[]
  question: {
    category: number
    value: number
    text: string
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
  /** Runs while the buzzers are open. */
  timer: Timer | null
  canUndo: boolean
  secret: { answer: string; accepted: string[] } | null
}

/** A column in one of the six places. `by` is null when it was drawn, or when that person was removed. */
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

interface Ruling {
  playerId: string
  points: number
  question: Open
  /** As they were before the ruling. */
  buzzers: Open['buzzers']
}

export class Punktewand implements Running {
  private phase: PunktewandView['phase'] = 'setup'
  private places: (Place | null)[] = Array(CATEGORY_COUNT).fill(null)
  private wall: { name: string; topic: string | null; cells: (Question | null)[] }[] = []
  /** Players without an entry have 0 points, so latecomers can simply join in. */
  private scores = new Map<string, number>()
  private question: Open | null = null
  private rulings: Ruling[] = []
  private used: UsedQuestions
  private topic: string | null = null
  private turnId: string | null = null
  /** Everyone in seat order while the turn player was last at the table, so a removed one still has a place in it. */
  private order: string[] = []
  private seats: Seats
  private clock: Clock
  /** What the clock is running for. */
  private wait: 'buzz' | 'answer' | null = null

  constructor(used: UsedQuestions, seats: Seats, topicId: string | null, changed: () => void) {
    this.used = used
    this.seats = seats
    this.clock = new Clock(changed)
    const topic = topics.find((t) => t.id === topicId)
    if (!topic) return
    this.topic = topic.name
    this.build(topic.categories)
  }

  view(id: string, seats: Seats): PunktewandView {
    this.settle(seats)
    const { directorId, ids } = seats
    const q = this.question
    return {
      phase: this.phase,
      directorId,
      turnId: this.turnId,
      topic: this.topic,
      setup:
        this.phase === 'setup'
          ? { places: this.places, played: columns.filter((c) => !this.isFresh(c)).map((c) => c.id) }
          : null,
      categories: this.wall.map((c) => ({ name: c.name, topic: c.topic, open: c.cells.map((x) => x !== null) })),
      scores: ids.filter((x) => x !== directorId).map((x) => ({ id: x, score: this.scores.get(x) ?? 0 })),
      question: q && {
        category: q.category,
        value: q.source.value,
        text: q.source.question,
        answer: q.revealed ? q.source.answer : null,
        buzzers: q.buzzers,
        buzzed: q.buzzed,
        lockedOut: q.lockedOut,
        solvedBy: q.solvedBy,
        timeUp: q.timeUp,
      },
      timer: this.clock.timer,
      canUndo: this.rulings.length > 0,
      secret: q && id === directorId ? { answer: q.source.answer, accepted: q.source.accepted } : null,
    }
  }

  act(id: string, raw: unknown, seats: Seats): boolean {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (m.a === 'buzz') return id !== seats.directorId && seats.ids.includes(id) && this.buzz(id)
    if (m.a === 'pick') return this.phase === 'setup' && this.pick(id, m.id)
    if (m.a === 'unpick') return this.phase === 'setup' && this.unpick(id, m.id, id === seats.directorId)
    if (id !== seats.directorId) return false
    const q = this.question
    switch (m.a) {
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
        if (!q || q.revealed) return false
        q.revealed = true
        q.buzzed = null
        q.buzzers = 'closed'
        return true
      // Skipping gives up on an unanswered question, closing leaves a finished one. Both use up the tile.
      case 'skip':
        return !!q && !isDone(q) && this.close(seats)
      case 'close':
        return !!q && isDone(q) && this.close(seats)
      case 'score': {
        const { id: who, delta } = m
        if (this.phase === 'setup' || typeof who !== 'string' || who === seats.directorId || !seats.ids.includes(who)) return false
        if (delta !== 100 && delta !== -100) return false
        this.add(who, delta)
        return true
      }
      case 'undo':
        return this.undo()
      case 'end':
        if (this.phase === 'setup' || this.phase === 'ranking') return false
        if (q) this.close(seats)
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
    this.places = this.places.map((p) => (p?.by && !seats.ids.includes(p.by) ? { ...p, by: null } : p))
    const plays = (id: string | null) => id !== null && id !== seats.directorId && seats.ids.includes(id)
    if (q && !isDone(q) && !plays(q.buzzed)) {
      q.buzzed = null
      q.buzzers = 'open'
    }
    if (this.phase === 'board' && !(plays(this.turnId) && seats.online.includes(this.turnId!))) this.advance(seats)
    if (this.turnId && seats.ids.includes(this.turnId)) this.order = seats.ids
    this.runClock()
  }

  /** Every change is followed by a view, so the clock only has to follow the state. */
  private runClock() {
    const { question: q, seats } = this
    const wait =
      !q || !seats.online.includes(seats.directorId!) ? null
      : q.timeUp ? 'answer'
      : !isDone(q) && q.buzzers === 'open' && !q.buzzed ? 'buzz'
      : null
    if (wait === this.wait) return
    this.pause()
    this.wait = wait
    if (wait === 'buzz') this.clock.start(BUZZ_MS, () => Object.assign(q!, { revealed: true, timeUp: true, buzzers: 'closed' }))
    if (wait === 'answer') this.clock.start(ANSWER_MS, () => this.close(this.seats), false)
  }

  /** The next connected player in seat order, at the start a random one. Stays if there is nobody else. */
  private advance({ directorId, ids, online }: Seats) {
    const at = this.order.indexOf(this.turnId!) + 1
    const next = this.turnId ? [...this.order.slice(at), ...this.order.slice(0, at), ...ids] : shuffled(ids)
    this.turnId = next.find((id) => id !== directorId && online.includes(id)) ?? (ids.includes(this.turnId!) ? this.turnId : null)
  }

  private isFresh = (c: Category) => VALUES.every((v) => c.questions.some((q) => q.value === v && !this.used.has(q.id)))
  private isPlayed = () => this.wall.every((c) => c.cells.every((x) => !x))
  private add = (id: string, points: number) => this.scores.set(id, (this.scores.get(id) ?? 0) + points)

  /** Only adds, so two people who click the same column at once do not cancel each other out. */
  private pick(by: string, id: unknown) {
    const column = columns.find((c) => c.id === id)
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
    const pool = shuffled(columns.filter((c) => this.isFresh(c) && !kept.some((p) => p?.id === c.id)))
    this.places = kept.map((p) => {
      const drawn = p ? undefined : pool.pop()
      return drawn ? { id: drawn.id, by: null } : p
    })
    return true
  }

  private begin() {
    if (this.places.includes(null)) return false
    this.build(this.places.map((p) => columns.find((c) => c.id === p!.id)!))
    return true
  }

  /** Tiles without an unasked question start empty, so a topic goes on where it was left. */
  private build(picked: Category[]) {
    this.wall = picked.map((c) => ({
      name: c.name,
      topic: c.topic ?? null,
      cells: VALUES.map((v) => shuffled(c.questions.filter((q) => q.value === v && !this.used.has(q.id)))[0] ?? null),
    }))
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
    this.question = {
      source, category: category as number, revealed: false, buzzers: 'closed', buzzed: this.turnId, lockedOut: [], solvedBy: null, timeUp: false,
    }
    this.phase = 'question'
    return true
  }

  private buzz(id: string) {
    const q = this.question
    if (!q || q.buzzers !== 'open' || q.buzzed || q.lockedOut.includes(id)) return false
    q.buzzed = id
    return true
  }

  private rule(q: Open, playerId: string, right: boolean) {
    const points = right ? q.source.value : -q.source.value
    this.rulings.push({ playerId, points, question: q, buzzers: q.buzzers })
    this.add(playerId, points)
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
    this.add(last.playerId, -last.points)
    const q = this.question
    // Buzzers that stay open get their full time again.
    if (this.wait === 'buzz') this.pause()
    // The question is still open: the same player is up for a new ruling. Otherwise only the points go back.
    if (q === last.question && !q.revealed) {
      q.solvedBy = null
      q.lockedOut = q.lockedOut.filter((x) => x !== last.playerId)
      q.buzzers = last.buzzers
      q.buzzed = last.playerId
    }
    return true
  }

  private close(seats: Seats) {
    this.question = null
    this.advance(seats)
    this.phase = this.isPlayed() ? 'ranking' : 'board'
    return true
  }
}

const isDone = (q: Open) => q.revealed || q.solvedBy !== null
