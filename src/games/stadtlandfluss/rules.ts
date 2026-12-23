import { shuffled } from '../game.ts'
import type { Running, Seats, Timer } from '../game.ts'
import { Clock, fold, tidy } from '../shared.ts'
import bank from './categories.json' with { type: 'json' }

export const ROUNDS = [3, 5, 8, 10]
export const LIMITS = [60, 120, 180]
export const PLACES = { min: 3, max: 10 }
export const ANSWER_MAX = 40
const LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWZ'
const CLASSIC = ['Stadt', 'Land', 'Fluss', 'Name', 'Tier', 'Beruf']
const DRAW_MS = 2_600
const LAST_MS = 5_000
const COUNT_MS = 1_000

export const groups = bank.groups
export const categories = groups.flatMap((g) => g.categories)

/** What counts when answers are compared: no article, capitals or spaces. */
export const essence = (text: string) => fold(text).trim().replace(/^(der|die|das|ein|eine|the)\s+(?=\S)/, '').replaceAll(' ', '')

/** A category on one of the places. `by` is null for a drawn one. */
export interface Place {
  id: string
  by: string | null
}

export interface Answer {
  id: string
  text: string
  state: 'gut' | 'leer' | 'buchstabe' | 'zweifel'
  doubts: number
  /** So many make it invalid. */
  needed: number
  /** You doubt it. */
  mine: boolean
  /** The host made it equal to another one. */
  linked: boolean
  points: number
}

export interface StadtLandFlussView {
  phase: 'setup' | 'draw' | 'write' | 'review' | 'standings' | 'over'
  places: (Place | null)[]
  rounds: number
  limit: number
  fits: boolean
  round: number
  letter: string | null
  players: {
    id: string
    score: number
    /** How many fields have something in them. Null for someone who joins with the next round. */
    filled: number | null
  }[]
  /** Your own fields. */
  mine: string[] | null
  stopper: string | null
  timer: Timer | null
  /** One category at a time. Nothing of the others is sent. */
  review: { category: number; answers: Answer[] } | null
  /** Only for the host: the answer that is about to be made equal to another one. */
  linking: string | null
}

export class StadtLandFluss implements Running {
  private seats: Seats
  private clock: Clock
  private changed: () => void
  private phase: StadtLandFlussView['phase'] = 'setup'
  private places: (Place | null)[] = Array(6).fill(null)
  private rounds = 5
  private limit = 120
  private round = 0
  private letters: string[] = []
  private letter: string | null = null
  private scores = new Map<string, number>()
  /** What everyone in this round has written so far. */
  private drafts = new Map<string, string[]>()
  private stopper: string | null = null
  private ticker: ReturnType<typeof setInterval> | undefined
  private category = 0
  /** Whose answer is doubted, and by whom. */
  private doubts = new Map<string, Set<string>>()
  /** Pairs of answers the host made equal. */
  private links: [string, string][] = []
  private linking: string | null = null

  constructor(seats: Seats, changed: () => void) {
    this.seats = seats
    this.changed = changed
    this.clock = new Clock(changed)
  }

  view(id: string, seats: Seats): StadtLandFlussView {
    this.settle(seats)
    const { phase } = this
    const review = phase === 'review'
    return {
      phase,
      places: this.places,
      rounds: this.rounds,
      limit: this.limit,
      fits: this.fits(),
      round: this.round,
      letter: phase === 'write' || review ? this.letter : null,
      players: [...this.scores].map(([who, score]) => ({ id: who, score, filled: this.drafts.get(who)?.filter(Boolean).length ?? null })),
      mine: phase === 'write' ? (this.drafts.get(id) ?? null) : null,
      stopper: this.stopper,
      timer: this.clock.timer,
      review: review
        ? {
            category: this.category,
            answers: this.judge().map(({ key: _, ...a }) => ({ ...a, mine: this.doubts.get(a.id)?.has(id) ?? false })),
          }
        : null,
      linking: id === seats.hostId ? this.linking : null,
    }
  }

  act(id: string, raw: unknown, seats: Seats): boolean {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    const isHost = id === seats.hostId
    switch (m.a) {
      case 'pick': {
        const free = this.places.indexOf(null)
        if (this.phase !== 'setup' || free < 0 || !categories.some((c) => c.id === m.id) || this.places.some((p) => p?.id === m.id)) return false
        this.places[free] = { id: m.id as string, by: id }
        return true
      }
      case 'unpick': {
        const at = this.places.findIndex((p) => p !== null && p.id === m.id && (isHost || p.by === null || p.by === id))
        if (this.phase !== 'setup' || at < 0) return false
        this.places[at] = null
        return true
      }
      case 'draft':
        // Saved without a word to the others. They hear about it from the ticker.
        this.write(id, m.text)
        return false
      case 'stop':
        this.write(id, m.text)
        if (this.phase !== 'write' || this.stopper || !this.drafts.get(id)?.every(Boolean)) return false
        this.stopper = id
        if (this.clock.left > LAST_MS) this.clock.start(LAST_MS, () => this.collect())
        return true
      case 'doubt': {
        const answer = this.phase === 'review' && this.judge().find((a) => a.id === m.id)
        if (!answer || answer.id === id || !this.drafts.has(id) || answer.state === 'leer' || answer.state === 'buchstabe') return false
        const by = this.doubts.get(answer.id) ?? new Set()
        if (!by.delete(id)) by.add(id)
        this.doubts.set(answer.id, by)
        return true
      }
      default:
        return isHost && this.direct(m)
    }
  }

  stop() {
    this.clock.stop()
    clearInterval(this.ticker)
  }

  /** What only the host may do. */
  private direct(m: Record<string, unknown>): boolean {
    const value = m.value as number
    if (this.phase === 'setup') {
      switch (m.a) {
        case 'places':
          if (!Number.isInteger(value) || value < PLACES.min || value > PLACES.max || value === this.places.length) return false
          while (this.places.length < value) this.places.push(null)
          // Free places go first.
          while (this.places.length > value) this.places.splice(this.places.includes(null) ? this.places.lastIndexOf(null) : -1, 1)
          return true
        case 'rounds':
          if (!ROUNDS.includes(value)) return false
          this.rounds = value
          return true
        case 'limit':
          if (!LIMITS.includes(value)) return false
          this.limit = value
          return true
        case 'shuffle':
          return this.fill(shuffled(categories))
        case 'classic':
          return this.fill(CLASSIC.map((name) => categories.find((c) => c.name === name)!))
        case 'begin':
          if (!this.fits()) return false
          this.scores = new Map(this.seats.online.map((id) => [id, 0]))
          this.letters = shuffled([...LETTERS])
          this.round = 0
          this.startRound()
          return true
        default:
          return false
      }
    }
    switch (m.a) {
      case 'same':
        return this.phase === 'review' && this.link(m.id)
      case 'next':
        if (this.phase === 'standings') this.startRound()
        else if (this.phase === 'review') this.nextCategory()
        else return false
        return true
      case 'end':
        if (this.phase === 'over') return false
        this.finish()
        return true
      case 'again':
        if (this.phase !== 'over') return false
        Object.assign(this, { phase: 'setup', scores: new Map(), drafts: new Map(), round: 0, letter: null })
        return true
      default:
        return false
    }
  }

  private fits = () => this.seats.online.length >= 2 && !this.places.includes(null)

  /** Keeps what people picked and fills the other places from this list. */
  private fill(list: { id: string }[]) {
    const kept = this.places.map((p) => (p?.by ? p : null))
    const pool = list.filter((c) => !kept.some((p) => p?.id === c.id))
    this.places = kept.map((p) => {
      const drawn = p ? undefined : pool.shift()
      return drawn ? { id: drawn.id, by: null } : p
    })
    return true
  }

  /** Someone who was removed is gone with all answers. Someone new plays from the next round on. */
  private settle(seats: Seats) {
    this.seats = seats
    this.places = this.places.map((p) => (p?.by && !seats.ids.includes(p.by) ? { ...p, by: null } : p))
    if (this.phase === 'setup') return
    for (const id of this.scores.keys()) {
      if (seats.ids.includes(id)) continue
      this.scores.delete(id)
      this.drafts.delete(id)
      this.doubts.delete(id)
      if (this.linking === id) this.linking = null
    }
    if (this.phase !== 'over') for (const id of seats.online) if (!this.scores.has(id)) this.scores.set(id, 0)
  }

  private startRound() {
    Object.assign(this, { phase: 'draw', letter: this.letters.pop()!, stopper: null, drafts: new Map() })
    this.round++
    this.clock.start(DRAW_MS, () => {
      this.drafts = new Map([...this.scores.keys()].map((id) => [id, this.places.map(() => '')]))
      this.phase = 'write'
      this.clock.start(this.limit * 1000, () => this.collect())
      const count = () => [...this.drafts.values()].map((d) => d.filter(Boolean).length).join()
      let sent = count()
      this.ticker = setInterval(() => {
        const now = count()
        if (now === sent) return
        sent = now
        this.changed()
      }, COUNT_MS)
    }, false)
  }

  private write(id: string, raw: unknown) {
    if (this.phase !== 'write' || id === this.stopper || !this.drafts.has(id) || !Array.isArray(raw) || raw.length !== this.places.length) return
    const texts = raw.map((text) => tidy(text, ANSWER_MAX))
    if (!texts.includes(null)) this.drafts.set(id, texts as string[])
  }

  private collect() {
    this.stop()
    this.phase = 'review'
    this.open(0)
  }

  private open(category: number) {
    this.category = category
    this.doubts.clear()
    this.links = []
    this.linking = null
  }

  private judges = () => this.seats.online.filter((id) => this.drafts.has(id))

  /** The answers of the open category with everything that follows from doubts and equal ones. */
  private judge() {
    const judges = this.judges()
    const list = [...this.drafts].map(([id, texts]) => {
      const text = texts[this.category]!
      const key = essence(text)
      const others = judges.filter((x) => x !== id)
      const doubts = others.filter((x) => this.doubts.get(id)?.has(x)).length
      const state: Answer['state'] = !text ? 'leer' : key[0] !== this.letter!.toLowerCase() ? 'buchstabe' : doubts * 2 > others.length ? 'zweifel' : 'gut'
      return { id, text, key, doubts, needed: Math.floor(others.length / 2) + 1, state, linked: this.links.some((pair) => pair.includes(key)) }
    })
    // Every answer gets the name of its group.
    const group = new Map(list.map((a) => [a.key, a.key]))
    for (const [a, b] of this.links) {
      const [from, to] = [group.get(a), group.get(b)]
      for (const [key, name] of group) if (name === from && to) group.set(key, to)
    }
    const good = list.filter((a) => a.state === 'gut')
    return list.map((a) => ({
      ...a,
      points: a.state !== 'gut' ? 0 : good.length === 1 ? 20 : good.some((b) => b !== a && group.get(b.key) === group.get(a.key)) ? 5 : 10,
    }))
  }

  /** Two clicks make two answers equal. A click on an equal one takes that back. */
  private link(id: unknown) {
    const list = this.judge()
    const answer = list.find((a) => a.id === id)
    if (!answer || answer.state === 'leer' || answer.state === 'buchstabe') return false
    const first = list.find((a) => a.id === this.linking)
    if (!first) {
      if (answer.linked) this.links = this.links.filter((pair) => !pair.includes(answer.key))
      else this.linking = answer.id
      return true
    }
    this.linking = null
    if (first.key !== answer.key) this.links.push([first.key, answer.key])
    return true
  }

  private nextCategory() {
    for (const { id, points } of this.judge()) this.scores.set(id, this.scores.get(id)! + points)
    if (this.category + 1 < this.places.length) return this.open(this.category + 1)
    if (this.round === this.rounds) this.finish()
    else {
      this.phase = 'standings'
      this.letter = null
    }
  }

  private finish() {
    this.stop()
    this.phase = 'over'
  }
}
