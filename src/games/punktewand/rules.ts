import { shuffled } from '../game.ts'
import type { Running, Seats, Topic, UsedQuestions } from '../game.ts'
import bank from './questions.json' with { type: 'json' }
import topicBank from './topics.json' with { type: 'json' }

const { topics } = topicBank

export const VALUES = [100, 200, 300, 400, 500]
export const CATEGORY_COUNT = 6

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
  questions: Question[]
}

/** "Gemischt" lets the director pick six categories. Every other topic is one whole wall. */
export const punktewandTopics = (used: UsedQuestions): Topic[] =>
  [{ id: 'mix', name: 'Gemischt', group: '', categories: bank.categories }, ...topics].map(({ id, name, group, categories }) => {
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
  /** Only during setup. `fresh` is false when a value has no unasked question left. */
  setup: { id: string; name: string; fresh: boolean; picked: boolean }[] | null
  categories: { name: string; open: boolean[] }[]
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
  } | null
  canUndo: boolean
  secret: { answer: string; accepted: string[] } | null
}

interface Open {
  source: Question
  category: number
  revealed: boolean
  buzzers: 'closed' | 'open'
  buzzed: string | null
  lockedOut: string[]
  solvedBy: string | null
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
  private picked: string[] = []
  private wall: { name: string; cells: (Question | null)[] }[] = []
  /** Players without an entry have 0 points, so latecomers can simply join in. */
  private scores = new Map<string, number>()
  private question: Open | null = null
  private rulings: Ruling[] = []
  private used: UsedQuestions
  private bank: Category[] = bank.categories
  private topic: string | null = null
  private turnId: string | null = null
  /** Everyone in seat order while the turn player was last at the table, so a removed one still has a place in it. */
  private order: string[] = []

  constructor(used: UsedQuestions, topicId: string | null = null) {
    this.used = used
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
          ? this.bank.map((c) => ({ id: c.id, name: c.name, fresh: this.isFresh(c), picked: this.picked.includes(c.id) }))
          : null,
      categories: this.wall.map((c) => ({ name: c.name, open: c.cells.map((x) => x !== null) })),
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
      },
      canUndo: this.rulings.length > 0,
      secret: q && id === directorId ? { answer: q.source.answer, accepted: q.source.accepted } : null,
    }
  }

  act(id: string, raw: unknown, seats: Seats): boolean {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (m.a === 'buzz') return id !== seats.directorId && seats.ids.includes(id) && this.buzz(id)
    if (id !== seats.directorId) return false
    const q = this.question
    switch (m.a) {
      case 'pick':
        return this.phase === 'setup' && this.pick(m.id)
      case 'shuffle':
        if (this.phase !== 'setup') return false
        this.picked = shuffled(this.bank.filter((c) => this.isFresh(c))).slice(0, CATEGORY_COUNT).map((c) => c.id)
        return true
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

  /** A player who was removed or became director must not hold up the game, nor one who is offline on the board. */
  private settle(seats: Seats) {
    const q = this.question
    const plays = (id: string | null) => id !== null && id !== seats.directorId && seats.ids.includes(id)
    if (q && !isDone(q) && !plays(q.buzzed)) {
      q.buzzed = null
      q.buzzers = 'open'
    }
    if (this.phase === 'board' && !(plays(this.turnId) && seats.online.includes(this.turnId!))) this.advance(seats)
    if (this.turnId && seats.ids.includes(this.turnId)) this.order = seats.ids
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

  private pick(id: unknown) {
    const category = this.bank.find((c) => c.id === id)
    if (!category) return false
    if (this.picked.includes(category.id)) this.picked = this.picked.filter((x) => x !== category.id)
    else if (this.picked.length < CATEGORY_COUNT && this.isFresh(category)) this.picked.push(category.id)
    else return false
    return true
  }

  private begin() {
    if (this.picked.length !== CATEGORY_COUNT) return false
    this.build(this.picked.map((id) => this.bank.find((c) => c.id === id)!))
    return true
  }

  /** Tiles without an unasked question start empty, so a topic goes on where it was left. */
  private build(columns: Category[]) {
    this.wall = columns.map((c) => ({
      name: c.name,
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
      source, category: category as number, revealed: false, buzzers: 'closed', buzzed: this.turnId, lockedOut: [], solvedBy: null,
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
