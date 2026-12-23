import { shuffled } from '../game.ts'
import type { Running, Seats, Timer } from '../game.ts'
import { Clock, following, Teams } from '../shared.ts'
import type { TeamsView } from '../shared.ts'
import bank from './items.json' with { type: 'json' }

export const ROUNDS = [10, 20, 30]
/** With several categories the next one comes after this many rounds. */
const BLOCK = 5
const PICK_MS = 15_000
/** Teams talk about it first. */
const TEAM_MS = 30_000
const SHOW_MS = 6_000

export type Mode = 'solo' | 'alle' | 'teams'
/** 1 is higher, -1 is lower. */
export type Pick = 1 | -1

export interface Item {
  id: string
  name: string
  value: number
  unit: string
  year: number
  source: string
}
export interface Category {
  id: string
  name: string
  question: string
  unit: string
  metric: string
  items: Item[]
}
export const categories: Category[] = bank.categories

/** Far enough apart to be fair. */
const apart = (a: Item, b: Item) => Math.abs(a.value - b.value) >= 0.05 * Math.max(Math.abs(a.value), Math.abs(b.value))

type Card = Omit<Item, 'id' | 'unit'>

export interface HoeherTieferView {
  phase: 'setup' | 'pick' | 'reveal' | 'over'
  mode: Mode
  /** What can be chosen with the people who are here. */
  modes: Mode[]
  chosen: string[]
  rounds: number
  teams: TeamsView
  fits: boolean
  round: number
  category: { name: string; question: string; unit: string; metric: string } | null
  left: Card | null
  /** Before the reveal only the name. */
  right: { name: string } | Card | null
  players: {
    id: string
    team: number | null
    score: number
    picked: boolean
    /** Your own, your team's, and everyone's after the reveal. */
    pick: Pick | null
    speaker: boolean
  }[]
  answer: Pick | null
  /** Per team: the points, and after the reveal what the team said. */
  scores: { score: number; pick: Pick | null }[]
  timer: Timer | null
  /** Solo: the longest streak with these categories on this PC. */
  best: number
  record: boolean
}

interface Player {
  id: string
  team: number | null
  score: number
}

export class HoeherTiefer implements Running {
  private seats: Seats
  private clock: Clock
  /** Survives the evening, on the host's PC. */
  private store: Record<string, string>
  private phase: HoeherTieferView['phase'] = 'setup'
  /** The choice for more than one person. */
  private wanted: Mode = 'alle'
  private mode: Mode = 'alle'
  private chosen = categories.map((c) => c.id)
  private rounds = 10
  private teams = new Teams()
  private players: Player[] = []
  private scores: number[] = []
  private speakers: (string | null)[] = []
  private picks = new Map<string, Pick>()
  private round = 0
  private order: Category[] = []
  private category: Category | null = null
  private seen = new Set<string>()
  private left: Item | null = null
  private right: Item | null = null
  private record = false

  constructor(seats: Seats, changed: () => void, store: Record<string, string>) {
    this.seats = seats
    this.clock = new Clock(changed)
    this.store = store
  }

  view(id: string, seats: Seats): HoeherTieferView {
    this.settle(seats)
    const { phase, category, left, right } = this
    const me = this.players.find((p) => p.id === id)
    const shown = phase === 'reveal'
    const card = ({ name, value, year, source }: Item) => ({ name, value, year, source })
    const modes: Mode[] = seats.online.length === 1 ? ['solo'] : ['alle', 'teams']
    return {
      phase,
      mode: phase === 'setup' ? this.modeNow() : this.mode,
      modes,
      chosen: this.chosen,
      rounds: this.rounds,
      teams: this.teams.view(seats.ids),
      fits: this.fits(),
      round: this.round,
      category: category && { name: category.name, question: category.question, unit: category.unit, metric: category.metric },
      left: left && card(left),
      right: right && (shown ? card(right) : { name: right.name }),
      players: this.players.map((p) => ({
        ...p,
        picked: this.picks.has(p.id),
        pick: shown || p.id === id || (me && me.team !== null && me.team === p.team) ? (this.picks.get(p.id) ?? null) : null,
        speaker: this.speakers.includes(p.id),
      })),
      answer: shown ? this.answer() : null,
      scores: this.scores.map((score, team) => ({ score, pick: shown ? this.said(team) : null })),
      timer: this.clock.timer,
      best: Number(this.bests()[this.key()]) || 0,
      record: this.record,
    }
  }

  act(id: string, raw: unknown, seats: Seats): boolean {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (m.a === 'pick') {
      if (this.phase !== 'pick' || (m.delta !== 1 && m.delta !== -1) || !this.players.some((p) => p.id === id) || this.picks.get(id) === m.delta) return false
      this.picks.set(id, m.delta)
      this.settle(seats)
      return true
    }
    if (this.phase === 'setup' && this.teams.act(id, m, seats)) return true
    return id === seats.hostId && this.direct(m)
  }

  stop() {
    this.clock.stop()
  }

  /** What only the host may do. */
  private direct(m: Record<string, unknown>): boolean {
    if (this.phase === 'setup') {
      switch (m.a) {
        case 'mode':
          if ((m.id !== 'alle' && m.id !== 'teams') || this.modeNow() === 'solo') return false
          this.wanted = m.id
          return true
        case 'category': {
          const { id } = m
          if (typeof id !== 'string' || !categories.some((c) => c.id === id)) return false
          this.chosen = categories.map((c) => c.id).filter((x) => (x === id) !== this.chosen.includes(x))
          return true
        }
        case 'all':
          this.chosen = categories.map((c) => c.id)
          return true
        case 'rounds':
          if (!ROUNDS.includes(m.value as number)) return false
          this.rounds = m.value as number
          return true
        case 'begin':
          return this.begin()
        default:
          return false
      }
    }
    switch (m.a) {
      case 'next':
        if (this.phase !== 'reveal') return false
        this.next()
        return true
      case 'end':
        if (this.phase === 'over') return false
        this.finish()
        return true
      case 'again':
        if (this.phase !== 'over') return false
        Object.assign(this, { phase: 'setup', players: [], scores: [], speakers: [], category: null, left: null, right: null, round: 0, record: false })
        return true
      default:
        return false
    }
  }

  private modeNow = (): Mode => (this.seats.online.length === 1 ? 'solo' : this.wanted)
  private fits = () => this.chosen.length > 0 && (this.modeNow() !== 'teams' || this.teams.fits(this.seats.online, 1))
  private answer = (): Pick => (this.right!.value > this.left!.value ? 1 : -1)
  private key = () => this.chosen.join()
  private bests = (): Record<string, number> => {
    try {
      return { ...JSON.parse(this.store.hoehertiefer ?? '{}') }
    } catch {
      // Broken by hand or by a crash. A new record replaces it.
      return {}
    }
  }

  /** Someone who was removed is gone. The round ends early once everyone who is here has chosen. */
  private settle(seats: Seats) {
    this.seats = seats
    this.players = this.players.filter((p) => seats.ids.includes(p.id))
    if (this.phase !== 'pick') return
    const here = this.players.filter((p) => seats.online.includes(p.id))
    if (here.length && here.every((p) => this.picks.has(p.id))) this.reveal()
  }

  private begin() {
    if (!this.fits()) return false
    const { online } = this.seats
    this.mode = this.modeNow()
    const { lists } = this.teams.view(online)
    const teamOf = (id: string) => (this.mode === 'teams' ? lists.findIndex((list) => list.includes(id)) : null)
    this.players = online.map((id) => ({ id, team: teamOf(id), score: 0 }))
    this.scores = this.mode === 'teams' ? lists.map(() => 0) : []
    this.speakers = this.scores.map(() => null)
    Object.assign(this, { round: 0, order: [], category: null, left: null, right: null, record: false })
    this.seen.clear()
    this.next()
    return true
  }

  private next() {
    const lost = this.mode === 'solo' && this.round > 0 && this.picks.get(this.players[0]!.id) !== this.answer()
    if (lost || (this.mode !== 'solo' && this.round === this.rounds)) return this.finish()
    if (!this.category || (this.chosen.length > 1 && this.round % BLOCK === 0)) {
      if (!this.order.length) {
        this.order = shuffled(categories.filter((c) => this.chosen.includes(c.id)))
        // Never the same one twice in a row.
        if (this.order.length > 1 && this.order.at(-1) === this.category) this.order.unshift(this.order.pop()!)
      }
      this.category = this.order.pop()!
      this.left = this.draw(null)
    } else this.left = this.right
    this.right = this.draw(this.left)
    this.round++
    this.picks.clear()
    this.speakers = this.speakers.map((last, team) => following(this.players.filter((p) => p.team === team).map((p) => p.id), last, (id) => this.seats.online.includes(id)))
    this.phase = 'pick'
    if (this.mode === 'solo') this.clock.stop()
    else this.clock.start(this.mode === 'teams' ? TEAM_MS : PICK_MS, () => this.reveal())
  }

  /** An item that was not there yet. When none is left that fits, the category starts over. */
  private draw(beside: Item | null) {
    const { items } = this.category!
    const fits = items.filter((i) => i !== beside && (!beside || apart(i, beside)))
    let fresh = fits.filter((i) => !this.seen.has(i.id))
    if (!fresh.length) {
      for (const i of items) if (i !== beside) this.seen.delete(i.id)
      fresh = fits
    }
    const item = shuffled(fresh)[0]!
    this.seen.add(item.id)
    return item
  }

  /** The majority of a team. In a tie its speaker decides, and without them nobody. */
  private said(team: number): Pick | null {
    const picks = this.players.filter((p) => p.team === team).flatMap((p) => this.picks.get(p.id) ?? [])
    const sum = picks.reduce<number>((a, b) => a + b, 0)
    return sum > 0 ? 1 : sum < 0 ? -1 : (this.picks.get(this.speakers[team] ?? '') ?? null)
  }

  private reveal() {
    this.phase = 'reveal'
    const answer = this.answer()
    if (this.mode === 'teams') this.scores = this.scores.map((score, team) => score + +(this.said(team) === answer))
    else for (const p of this.players) if (this.picks.get(p.id) === answer) p.score++
    if (this.mode === 'solo') {
      const { score } = this.players[0]!
      const bests = this.bests()
      if (score > (Number(bests[this.key()]) || 0)) {
        this.record = true
        this.store.hoehertiefer = JSON.stringify({ ...bests, [this.key()]: score })
      }
    }
    this.clock.start(SHOW_MS, () => this.next(), false)
  }

  private finish() {
    this.clock.stop()
    this.picks.clear()
    Object.assign(this, { phase: 'over', left: null, right: null, category: null })
  }
}
