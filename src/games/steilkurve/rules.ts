import { shuffled } from '../game.ts'
import type { Running, Seats, UsedQuestions } from '../game.ts'
import { Teams } from '../shared.ts'
import type { TeamsView } from '../shared.ts'
import bank from './questions.json' with { type: 'json' }

export const QUESTIONS = 30
export const TEAM_MIN = 1
/** Without the director. */
export const PLAYERS_MIN = 2
export const JOKERS = ['halb', 'spion', 'risiko'] as const
export type Joker = (typeof JOKERS)[number]
export const MODES = ['alle', 'teams'] as const
export type Mode = (typeof MODES)[number]

/** What question n is worth. This is also its level. */
export const worth = (n: number) => Math.ceil(n / 2)

interface Question {
  id: string
  topic: string
  level: number
  question: string
  answer: string
  wrong: string[]
}

export interface PlayerState {
  id: string
  team: number | null
  score: number
  /** The jokers that are gone. */
  used: Joker[]
  /** Everyone may know that somebody has answered. */
  locked: boolean
  /** Which answer: only for the player, the director and the spy. For everyone after the reveal. */
  pick: number | null
  /** The points of this question, after the reveal. */
  delta: number | null
}

export interface SteilkurveView {
  phase: 'setup' | 'question' | 'reveal' | 'over'
  directorId: string | null
  mode: Mode
  modes: readonly Mode[]
  setup: TeamsView | null
  fits: boolean
  number: number
  value: number
  question: { text: string; answers: string[] } | null
  /** Only the director gets it before the reveal. */
  right: number | null
  players: PlayerState[]
  /** One score per team, empty without teams. */
  teams: number[]
  /** The teams started with different sizes, so their scores are averages. */
  average: boolean
  /** Who used which joker on this question. A new `n` is a new use. */
  joker: { id: string; kind: Joker; n: number } | null
  /** What your own 50/50 took away. Nobody else learns about it. */
  removed: number[]
  /** Only for the director: people are still thinking, and the next click reveals anyway. */
  asked: boolean
}

interface Player {
  id: string
  team: number | null
  score: number
  used: Joker[]
  pick: number | null
  delta: number | null
  /** Kicked or now the director. The points stay with the team. */
  gone: boolean
}

/** The director sets up the teams like a host, and is not one of the people to share out. */
const withoutDirector = ({ directorId, hostId, ids, online }: Seats): Seats => ({
  directorId, hostId: directorId ?? hostId, ids: ids.filter((id) => id !== directorId), online: online.filter((id) => id !== directorId),
})

export class Steilkurve implements Running {
  private used: UsedQuestions
  private bank: Question[]
  private phase: SteilkurveView['phase'] = 'setup'
  private mode: Mode = 'alle'
  private picked = new Teams()
  private players: Player[] = []
  private number = 0
  private question: { text: string; answers: string[]; right: number } | null = null
  private joker: SteilkurveView['joker'] = null
  private jokers = 0
  private removed: number[] = []
  private asked = false

  constructor(used: UsedQuestions, questions: Question[] = bank.questions) {
    this.used = used
    this.bank = questions
  }

  view(id: string, seats: Seats): SteilkurveView {
    this.settle(seats)
    const { phase, question, joker } = this
    const isDirector = id === seats.directorId
    const table = withoutDirector(seats)
    const open = phase === 'reveal' || isDirector
    const seesPicks = open || (joker?.kind === 'spion' && joker.id === id)
    const sizes = this.teamSizes()
    const average = new Set(sizes).size > 1
    return {
      phase,
      directorId: seats.directorId,
      mode: this.mode,
      modes: MODES,
      setup: phase === 'setup' && this.mode === 'teams' ? this.picked.view(table.ids) : null,
      fits: this.fits(table),
      number: this.number,
      value: worth(this.number),
      question: question && { text: question.text, answers: question.answers },
      right: open ? (question?.right ?? null) : null,
      players: this.players.filter((p) => !p.gone).map((p) => ({
        id: p.id, team: p.team, score: p.score, used: p.used, locked: p.pick !== null,
        pick: seesPicks || p.id === id ? p.pick : null, delta: p.delta,
      })),
      teams: sizes.map((size, team) => {
        const sum = this.players.reduce((n, p) => n + (p.team === team ? p.score : 0), 0)
        return average ? Math.round((sum / size) * 10) / 10 : sum
      }),
      average,
      joker,
      removed: joker?.id === id ? this.removed : [],
      asked: isDirector && this.asked,
    }
  }

  act(id: string, raw: unknown, seats: Seats): boolean | 'director' {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (this.phase === 'setup' && this.mode === 'teams' && this.picked.act(id, m, withoutDirector(seats))) return true
    if (id === seats.directorId) return this.direct(m, seats)
    const me = this.player(id)
    if (this.phase !== 'question' || !me || me.pick !== null) return false
    switch (m.a) {
      case 'answer': {
        const value = m.value as number
        if (![0, 1, 2, 3].includes(value) || (this.joker?.id === id && this.removed.includes(value))) return false
        me.pick = value
        return true
      }
      case 'joker':
        return this.play(me, JOKERS.find((j) => j === m.id))
      default:
        return false
    }
  }

  private direct(m: Record<string, unknown>, seats: Seats): boolean | 'director' {
    const { phase } = this
    const running = phase === 'question' || phase === 'reveal'
    switch (m.a) {
      case 'mode': {
        const mode = MODES.find((x) => x === m.id)
        if (phase !== 'setup' || !mode || mode === this.mode) return false
        this.mode = mode
        return true
      }
      case 'begin': {
        const table = withoutDirector(seats)
        if (phase !== 'setup' || !this.fits(table)) return false
        const { lists } = this.picked.view(table.online)
        const teams = this.mode === 'teams' ? lists.map((ids, team) => ({ ids, team })) : [{ ids: table.online, team: null }]
        this.players = teams.flatMap(({ ids, team }) => ids.map((id) => ({ id, team, score: 0, used: [], pick: null, delta: null, gone: false })))
        this.number = 1
        this.ask()
        return true
      }
      case 'next':
        if (phase !== 'reveal') return false
        if (this.number === QUESTIONS) this.finish()
        else {
          this.number++
          this.ask()
        }
        return true
      case 'reveal':
        if (phase !== 'question') return false
        if (!this.asked && this.players.some((p) => !p.gone && p.pick === null && seats.online.includes(p.id))) {
          this.asked = true
          return 'director'
        }
        this.reveal()
        return true
      case 'swap': {
        if (phase !== 'question') return false
        const by = this.players.find((p) => p.id === this.joker?.id)
        if (by) by.used = by.used.filter((j) => j !== this.joker!.kind)
        this.ask()
        return true
      }
      case 'release': {
        const p = this.player(m.id)
        if (phase !== 'question' || !p || p.pick === null) return false
        p.pick = null
        this.asked = false
        return true
      }
      case 'score': {
        const p = this.player(m.id)
        if (!running || !p || (m.delta !== 1 && m.delta !== -1)) return false
        p.score += m.delta * worth(this.number)
        return true
      }
      case 'end':
        if (!running) return false
        this.finish()
        return true
      case 'again':
        if (phase !== 'over') return false
        Object.assign(this, { phase: 'setup', players: [], number: 0 })
        return true
      default:
        return false
    }
  }

  private player = (id: unknown) => this.players.find((p) => p.id === id && !p.gone)
  private fits = ({ online }: Seats) => (this.mode === 'teams' ? this.picked.fits(online, TEAM_MIN) : online.length >= PLAYERS_MIN)

  /** How many people each team started with. */
  private teamSizes() {
    const sizes: number[] = []
    for (const { team } of this.players) if (team !== null) sizes[team] = (sizes[team] ?? 0) + 1
    return sizes
  }

  private settle({ directorId, ids }: Seats) {
    for (const p of this.players) if (p.id === directorId || !ids.includes(p.id)) p.gone = true
  }

  /** Puts a new question of the current level on the table. */
  private ask() {
    const { question, answer, wrong } = this.draw(worth(this.number))
    const answers = shuffled([answer, ...wrong])
    this.question = { text: question, answers, right: answers.indexOf(answer) }
    this.clear('question')
  }

  private draw(level: number) {
    const fitting = this.bank.filter((q) => q.level === level)
    const fresh = fitting.filter((q) => !this.used.has(q.id))
    const oldest = () => this.used.order().flatMap((id) => fitting.find((q) => q.id === id) ?? [])
    const question = (fresh.length ? shuffled(fresh) : oldest())[0]!
    this.used.add(question.id)
    return question
  }

  private play(me: Player, joker: Joker | undefined) {
    if (!joker || this.joker || me.used.includes(joker)) return false
    me.used = [...me.used, joker]
    this.joker = { id: me.id, kind: joker, n: ++this.jokers }
    if (joker === 'halb') this.removed = shuffled([0, 1, 2, 3].filter((i) => i !== this.question!.right)).slice(0, 2)
    return true
  }

  private reveal() {
    const value = worth(this.number)
    for (const p of this.players) {
      if (p.gone) continue
      const risky = this.joker?.kind === 'risiko' && this.joker.id === p.id
      p.delta = p.pick === this.question!.right ? value * (risky ? 2 : 1) : risky ? -value : 0
      p.score += p.delta
    }
    this.phase = 'reveal'
    this.asked = false
  }

  private finish() {
    this.question = null
    this.clear('over')
  }

  private clear(phase: SteilkurveView['phase']) {
    Object.assign(this, { phase, joker: null, removed: [], asked: false })
    for (const p of this.players) Object.assign(p, { pick: null, delta: null })
  }
}
