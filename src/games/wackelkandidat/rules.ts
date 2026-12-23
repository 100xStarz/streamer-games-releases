import { shuffled } from '../game.ts'
import type { Running, Seats, Timer, UsedQuestions } from '../game.ts'
import bank from './questions.json' with { type: 'json' }

export const START_HEARTS = 3
/** Question turns per player and round. Each player gets one of every level, so rounds stay fair. */
const LEVELS = ['easy', 'medium', 'hard']
const ANSWER_MS = 30_000
const VOTE_MS = 60_000
const EXTEND_MS = 30_000

export interface Question {
  id: string
  topic: string
  level: string
  question: string
  answer: string
  accepted: string[]
}

/** A question answered wrong. Everyone may see it, because the director has ruled on it. */
export interface Wrong {
  text: string
  /** Null when the director asked without a card. */
  answer: string | null
}

export interface Candidate {
  id: string
  hearts: number
  joker: boolean
  /** One entry per answered question of this round, or of this sudden-death pair: true for right. */
  results: (true | Wrong)[]
  /** Vote phase: has this player voted? Never says for whom. */
  voted: boolean
  /** Filled for everyone once the votes are revealed. */
  votes: number | null
}

/** What one player may see. `secret` is only ever filled for the director. */
export interface WackelkandidatView {
  directorId: string | null
  round: number
  phase: Phase
  /** The two last players answer in pairs until one is right and the other wrong. */
  sudden: boolean
  candidates: Candidate[]
  /** Who answers now, or next while no question is open. */
  activeId: string | null
  /** Questions still to come this round. */
  turnsLeft: number
  question: {
    topic: string
    level: string
    text: string
    /** Filled for everyone once the director has ruled. */
    answer: string | null
    ruled: boolean | null
    /** Who handed this question on with the joker. */
    passedBy: string | null
  } | null
  timer: Timer | null
  /** Your own vote, so your screen can show it. */
  myVote: string | null
  /** Players in the runoff, or in a tie that is still open. */
  tied: string[] | null
  /** The runoff tied as well: the director picks who loses the heart. */
  mustDecide: boolean
  /** The full-screen moment. */
  heartLoss: { id: string; hearts: number } | null
  canUndo: boolean
  secret: { answer: string; accepted: string[] } | null
}

type Phase = 'question' | 'vote' | 'reveal' | 'over'

interface Turn {
  id: string
  level: string
}

interface State {
  phase: Phase
  round: number
  sudden: boolean
  players: { id: string; hearts: number; joker: boolean; results: Candidate['results'] }[]
  turns: Turn[]
  question: { source: Question; turn: Turn; ruled: boolean | null; passedBy: string | null } | null
  /** `since` is null while paused. */
  timer: { total: number; left: number; since: number | null } | null
  votes: Map<string, string>
  totals: Map<string, number> | null
  tied: string[] | null
  runoff: boolean
  heartLoss: { id: string; hearts: number } | null
}

const NO_CARD: Question = {
  id: '',
  topic: 'Ohne Karte',
  level: 'medium',
  question: 'Alle Fragekarten sind gespielt. Die Spielleitung stellt eine eigene Frage.',
  answer: 'Stell eine eigene Frage',
  accepted: [],
}

export class Wackelkandidat implements Running {
  private s: State
  /** The state before every step of the director and before every joker. */
  private past: State[] = []
  /** Once an answer was shown, undoing the ruling cannot make it a secret again. */
  private shown = new Set<string>()
  private used: UsedQuestions
  private bank: Question[]

  constructor(used: UsedQuestions, { directorId, ids }: Seats, questions: Question[] = bank.questions) {
    this.used = used
    this.bank = questions
    this.s = {
      phase: 'question', round: 0, sudden: false, turns: [], question: null, timer: null,
      players: ids.filter((id) => id !== directorId).map((id) => ({ id, hearts: START_HEARTS, joker: true, results: [] })),
      votes: new Map(), totals: null, tied: null, runoff: false, heartLoss: null,
    }
    this.newRound()
  }

  view(id: string, seats: Seats): WackelkandidatView {
    this.settle(seats)
    const { s } = this
    const q = s.question
    const known = !!q && (q.ruled !== null || this.shown.has(q.source.id))
    return {
      directorId: seats.directorId,
      round: s.round,
      phase: s.phase,
      sudden: s.sudden,
      candidates: s.players.map((p) => ({
        ...p,
        voted: s.phase === 'vote' && s.votes.has(p.id),
        votes: s.totals?.get(p.id) ?? null,
      })),
      activeId: s.phase === 'question' ? (q?.turn.id ?? s.turns[0]?.id ?? null) : null,
      turnsLeft: s.turns.length,
      question: q && {
        topic: q.source.topic,
        level: q.source.level,
        text: q.source.question,
        answer: known && q.source.id ? q.source.answer : null,
        ruled: q.ruled,
        passedBy: q.passedBy,
      },
      timer: s.timer && { total: s.timer.total, left: this.left(), running: s.timer.since !== null },
      myVote: s.phase === 'vote' ? (s.votes.get(id) ?? null) : null,
      tied: s.tied,
      mustDecide: s.phase === 'reveal' && s.runoff && s.tied !== null,
      heartLoss: s.heartLoss,
      canUndo: this.past.length > 0,
      secret: q && id === seats.directorId ? { answer: q.source.answer, accepted: q.source.accepted } : null,
    }
  }

  act(id: string, raw: unknown, seats: Seats): boolean {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (m.a === 'vote') return this.vote(id, m.id)
    if (m.a === 'joker') return this.pass(id, m.id)
    if (id !== seats.directorId) return false
    switch (m.a) {
      case 'pause':
        return this.toggleTimer()
      case 'restart':
        if (!this.isAsking()) return false
        this.startTimer(ANSWER_MS)
        return true
      case 'extend':
        if (this.s.phase !== 'vote') return false
        this.startTimer(this.left() + EXTEND_MS)
        return true
      case 'undo': {
        const before = this.past.pop()
        if (before) this.s = before
        return !!before
      }
      default:
        return this.step(() => this.direct(m))
    }
  }

  /** The director is gone: the clock waits for the next one. */
  pause() {
    if (this.s.timer?.since) this.toggleTimer()
  }

  /** Steps that can be undone. */
  private direct(m: Record<string, unknown>): boolean {
    const { s } = this
    const q = s.question
    switch (m.a) {
      case 'next':
        return this.next()
      case 'right':
      case 'wrong':
        if (!q || q.ruled !== null) return false
        q.ruled = m.a === 'right'
        this.player(q.turn.id)!.results.push(
          q.ruled || (q.source.id ? { text: q.source.question, answer: q.source.answer } : { text: 'Eigene Frage der Spielleitung', answer: null }),
        )
        if (q.source.id) this.shown.add(q.source.id)
        s.timer = null
        return true
      case 'swap':
        if (!q || q.ruled !== null) return false
        this.ask(q.turn, q.passedBy)
        return true
      case 'closeVote':
        return s.phase === 'vote' && this.count()
      case 'runoff':
        if (s.phase !== 'reveal' || !s.tied || s.runoff) return false
        this.startVote(s.tied)
        return true
      case 'decide':
        if (s.phase !== 'reveal' || !s.runoff || typeof m.id !== 'string' || !s.tied?.includes(m.id)) return false
        s.tied = null
        this.loseHeart(m.id)
        return true
      case 'hearts': {
        const p = this.player(m.id)
        const hearts = (p?.hearts ?? 0) + Number(m.delta)
        if (!p || (m.delta !== 1 && m.delta !== -1) || hearts < 0 || hearts > START_HEARTS || s.phase === 'over') return false
        // Someone has to be left to win.
        if (hearts === 0 && this.alive().length === 1) return false
        p.hearts = hearts
        return true
      }
      case 'jokers': {
        const p = this.player(m.id)
        if (!p) return false
        p.joker = !p.joker
        return true
      }
      case 'end':
        if (s.phase === 'over') return false
        this.finish()
        return true
      default:
        return false
    }
  }

  private step(change: () => boolean) {
    // A restored clock waits, so nobody loses time to a correction.
    const before = structuredClone(this.s)
    if (before.timer) Object.assign(before.timer, { left: this.left(), since: null })
    if (!change()) return false
    this.past.push(before)
    return true
  }

  private player = (id: unknown) => this.s.players.find((p) => p.id === id)
  private alive = () => this.s.players.filter((p) => p.hearts > 0)
  private isAlive = (id: string) => !!this.player(id)?.hearts
  private allVoted = () => this.s.votes.size > 0 && this.alive().every((p) => this.s.votes.has(p.id))
  private isAsking = () => this.s.question?.ruled === null

  /** A player who was removed, became director or has no hearts left must not hold up the game. */
  private settle({ directorId, ids }: Seats) {
    const { s } = this
    s.players = s.players.filter((p) => p.id !== directorId && ids.includes(p.id))
    s.turns = s.turns.filter((t) => this.isAlive(t.id))
    const q = s.question
    if (q && (!ids.includes(q.turn.id) || (q.ruled === null && !this.isAlive(q.turn.id)))) {
      s.question = null
      s.timer = null
    }
    for (const [voter, target] of s.votes) if (!this.isAlive(voter) || !this.isAlive(target)) s.votes.delete(voter)
    // Deciding for only one person needs no vote, but the director still confirms it.
    if (s.phase !== 'over' && s.tied) {
      s.tied = s.tied.filter(this.isAlive)
      if (!s.tied.length) s.tied = null
    }
    if (s.heartLoss && !this.player(s.heartLoss.id)) s.heartLoss = null
    // Nobody is left to wait for. Not a step to undo: undoing it would only close the vote again.
    if (s.phase === 'vote' && this.allVoted()) this.count()
  }

  private newRound() {
    const { s } = this
    Object.assign(s, { phase: 'question', round: s.round + 1, sudden: false, question: null, timer: null, totals: null, tied: null, runoff: false, heartLoss: null })
    for (const p of s.players) p.results = []
    const alive = this.alive()
    let orders: string[][]
    do orders = alive.map(() => shuffled(LEVELS))
    while (alive.length > 1 && LEVELS.some((_, n) => orders.every((o) => o[n] === orders[0]![n])))
    s.turns = LEVELS.flatMap((_, n) => alive.map(({ id }, i) => ({ id, level: orders[i]![n]! })))
  }

  private next(): boolean {
    const { s } = this
    if (s.phase === 'vote' || s.phase === 'over' || this.isAsking() || (s.phase === 'reveal' && s.tied)) return false
    if (this.alive().length <= 1) this.finish()
    else if (s.phase === 'reveal') this.newRound()
    else if (s.turns.length) this.ask(s.turns.shift()!, null)
    else if (this.alive().length > 2) this.startVote(null)
    else this.duel()
    return true
  }

  private ask(turn: Turn, passedBy: string | null) {
    this.s.question = { source: this.draw(turn.level), turn, ruled: null, passedBy }
    this.startTimer(ANSWER_MS)
  }

  /** An unused question of this level, else of any level, else the director makes one up. */
  private draw(level: string) {
    const fresh = this.bank.filter((q) => !this.used.has(q.id))
    const fitting = fresh.filter((q) => q.level === level)
    const pool = fitting.length ? fitting : fresh
    const source = pool[Math.floor(Math.random() * pool.length)]
    if (!source) return NO_CARD
    this.used.add(source.id)
    return source
  }

  /** The joker: `to` gets this question, and `id` a new one afterwards. */
  private pass(id: string, to: unknown) {
    const q = this.s.question
    const from = this.player(id)
    if (!q || q.turn.id !== id || q.ruled !== null || !from?.joker || this.s.sudden) return false
    // A question that was already handed on, or whose answer is out, stays where it is.
    if (q.passedBy || this.shown.has(q.source.id)) return false
    if (typeof to !== 'string' || to === id || !this.isAlive(to)) return false
    return this.step(() => {
      this.player(id)!.joker = false
      this.s.turns.unshift(q.turn)
      this.s.question = { ...q, turn: { id: to, level: q.turn.level }, passedBy: id }
      this.startTimer(ANSWER_MS)
      return true
    })
  }

  private startVote(tied: string[] | null) {
    Object.assign(this.s, { phase: 'vote', question: null, votes: new Map(), totals: null, tied, runoff: tied !== null, heartLoss: null })
    this.startTimer(VOTE_MS)
  }

  private vote(id: string, target: unknown) {
    const { s } = this
    if (s.phase !== 'vote' || this.left() <= 0 || !this.isAlive(id)) return false
    if (typeof target !== 'string' || target === id || !this.isAlive(target) || (s.tied && !s.tied.includes(target))) return false
    // The last missing vote counts at once. Undo leads back to the vote without it.
    if (this.alive().every((p) => p.id === id || s.votes.has(p.id))) {
      return this.step(() => {
        s.votes.set(id, target)
        return this.count()
      })
    }
    s.votes.set(id, target)
    return true
  }

  private count() {
    const { s } = this
    const targets = s.tied ?? this.alive().map((p) => p.id)
    const votes = [...s.votes.values()]
    s.totals = new Map(targets.map((id) => [id, votes.filter((v) => v === id).length]))
    const most = Math.max(...s.totals.values())
    const top = targets.filter((id) => s.totals!.get(id) === most)
    Object.assign(s, { phase: 'reveal', timer: null, votes: new Map() })
    s.tied = top.length > 1 ? top : null
    if (top.length === 1) this.loseHeart(top[0]!)
    return true
  }

  /** Two left: fewer right answers loses a heart. If equal, both get one more question each. */
  private duel() {
    const { s } = this
    const [a, b] = this.alive()
    const right = (p: typeof a) => p!.results.filter((r) => r === true).length
    s.question = null
    if (right(a) !== right(b)) {
      s.phase = 'reveal'
      return this.loseHeart(right(a) < right(b) ? a!.id : b!.id)
    }
    s.sudden = true
    a!.results = []
    b!.results = []
    s.turns = [a!, b!].map(({ id }) => ({ id, level: 'medium' }))
  }

  private loseHeart(id: string) {
    const p = this.player(id)!
    // The last heart of the last player stays, whatever was corrected before.
    if (p.hearts === 1 && this.alive().length === 1) return
    p.hearts--
    this.s.heartLoss = { id, hearts: p.hearts }
  }

  private finish() {
    Object.assign(this.s, { phase: 'over', question: null, timer: null, turns: [], totals: null, tied: null, heartLoss: null })
  }

  private left() {
    const t = this.s.timer
    return t ? Math.max(0, t.left - (t.since === null ? 0 : Date.now() - t.since)) : 0
  }

  private startTimer(ms: number) {
    this.s.timer = { total: Math.max(ms, this.s.phase === 'vote' ? VOTE_MS : ANSWER_MS), left: ms, since: Date.now() }
  }

  private toggleTimer() {
    const t = this.s.timer
    if (!t) return false
    Object.assign(t, { left: this.left(), since: t.since === null ? Date.now() : null })
    return true
  }
}
