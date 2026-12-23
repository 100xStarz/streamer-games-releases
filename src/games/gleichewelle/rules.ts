import { shuffled } from '../game.ts'
import type { Running, Seats, Timer, UsedQuestions } from '../game.ts'
import { Clock, fold, following, Teams, tidy } from '../shared.ts'
import type { TeamsView } from '../shared.ts'
import bank from './topics.json' with { type: 'json' }

export const WAVE_MIN = 4
export const TEAM_MIN = 2
export const TURNS = [4, 6, 8]
export const CLUE_MAX = 40
const CLUE_MS = 60_000
const GUESS_MS = 90_000
export const SCALE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
export const JOKERS = ['risiko', 'zweite', 'schere'] as const
export type Joker = (typeof JOKERS)[number]

interface Topic {
  id: string
  name: string
  low: string
  high: string
}
const topics: Topic[] = bank.groups.flatMap((g) => g.topics)

const NUMBERS = ['zwei', 'drei', 'vier', 'funf', 'fuenf', 'sechs', 'sieben', 'acht', 'neun', 'zehn']
/** These say nothing about a topic, so a clue may use them. */
const SMALL = ['der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'im', 'in', 'am', 'an', 'auf', 'aus', 'bei', 'beim', 'fur', 'mit', 'von', 'vom', 'vor', 'zu', 'zum', 'zur', 'und', 'oder', 'so', 'als', 'man', 'nach']
const words = (text: string) => fold(text).split(/[^\p{L}]+/u).filter(Boolean)

/** Why this clue is not allowed, or null. */
export function objection(clue: string, topic: Omit<Topic, 'id'>) {
  if (!clue) return 'Schreib erst einen Hinweis.'
  if (/\p{N}/u.test(clue)) return 'Ziffern sind nicht erlaubt.'
  const said = words(clue)
  const number = said.find((w) => NUMBERS.includes(w))
  if (number) return 'Zahlwörter von zwei bis zehn sind nicht erlaubt.'
  const taboo = words(`${topic.name} ${topic.low} ${topic.high}`).filter((w) => !SMALL.includes(w))
  const at = said.findIndex((w) => taboo.includes(w))
  // Shown as it was typed.
  return at < 0 ? null : `„${clue.split(/[^\p{L}\p{M}]+/u).filter(Boolean)[at]}“ steht schon im Thema.`
}

export interface GleicheWelleView {
  phase: 'setup' | 'clue' | 'guess' | 'reveal' | 'skip' | 'over'
  /** Turns per team. */
  turns: number
  setup: TeamsView | null
  fits: boolean
  teams: { ids: string[]; score: number; used: Joker[] }[]
  /** Which turn of each team this is. */
  lap: number
  playoff: boolean
  team: number
  giver: string | null
  role: 'giver' | 'guesser' | 'other' | 'watcher'
  topic: Omit<Topic, 'id'> | null
  /** Never sent to the guessers or to someone who only watches before the reveal. */
  number: number | null
  clue: string | null
  /** Only for the clue giver: what was wrong with the last try. */
  problem: string | null
  marker: number | null
  confirmed: string[]
  removed: number[]
  joker: Joker | null
  points: number | null
  skipped: 'leer' | 'zeit' | null
  timer: Timer | null
}

export class GleicheWelle implements Running {
  private used: UsedQuestions
  private seats: Seats
  private clock: Clock
  private phase: GleicheWelleView['phase'] = 'setup'
  private turns = 6
  private picked = new Teams()
  private teams: { ids: string[]; score: number; used: Joker[]; last: string | null }[] = []
  /** Teams that still have a turn in this lap. */
  private queue: number[] = []
  private lap = 0
  private playoff = false
  private team = 0
  private giver: string | null = null
  private topic: Topic | null = null
  private number = 0
  private clue: string | null = null
  private problem: string | null = null
  private marker: number | null = null
  private confirmed = new Set<string>()
  private removed: number[] = []
  private joker: Joker | null = null
  private points: number | null = null
  private skipped: GleicheWelleView['skipped'] = null

  constructor(used: UsedQuestions, seats: Seats, changed: () => void) {
    this.used = used
    this.seats = seats
    this.clock = new Clock(changed)
  }

  view(id: string, seats: Seats): GleicheWelleView {
    this.settle(seats)
    const { phase, topic } = this
    const running = phase === 'clue' || phase === 'guess'
    const role = this.role(id)
    const knows = phase === 'reveal' || (running && (role === 'giver' || role === 'other'))
    return {
      phase,
      turns: this.turns,
      setup: phase === 'setup' ? this.picked.view(seats.ids) : null,
      fits: this.picked.fits(seats.online, TEAM_MIN),
      teams: this.teams.map(({ ids, score, used }) => ({ ids, score, used })),
      lap: this.lap,
      playoff: this.playoff,
      team: this.team,
      giver: this.giver,
      role,
      topic: topic && { name: topic.name, low: topic.low, high: topic.high },
      number: knows ? this.number : null,
      clue: this.clue,
      problem: role === 'giver' ? this.problem : null,
      marker: this.marker,
      confirmed: [...this.confirmed],
      removed: this.removed,
      joker: this.joker,
      points: this.points,
      skipped: this.skipped,
      timer: this.clock.timer,
    }
  }

  act(id: string, raw: unknown, seats: Seats): boolean {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (this.phase === 'setup' && this.picked.act(id, m, seats)) return true
    if (id === seats.hostId && this.direct(m)) return true
    if (this.phase === 'clue' && m.a === 'clue' && id === this.giver) return this.say(m.text)
    if (this.phase !== 'guess' || this.role(id) !== 'guesser') return false
    switch (m.a) {
      case 'mark': {
        const value = m.value as number
        if (!SCALE.includes(value) || this.removed.includes(value) || this.marker === value) return false
        this.marker = value
        this.confirmed.clear()
        return true
      }
      case 'confirm':
        if (this.marker === null || this.confirmed.has(id)) return false
        this.confirmed.add(id)
        this.settle(seats)
        return true
      case 'joker':
        return this.play(JOKERS.find((j) => j === m.id))
      default:
        return false
    }
  }

  stop() {
    this.clock.stop()
  }

  private direct(m: Record<string, unknown>): boolean {
    switch (m.a) {
      case 'turns':
        if (this.phase !== 'setup' || !TURNS.includes(m.value as number)) return false
        this.turns = m.value as number
        return true
      case 'begin':
        if (this.phase !== 'setup' || !this.picked.fits(this.seats.online, TEAM_MIN)) return false
        this.teams = this.picked.view(this.seats.online).lists.map((ids) => ({ ids, score: 0, used: [], last: null }))
        Object.assign(this, { queue: [], lap: 0, playoff: false })
        this.nextTurn()
        return true
      case 'next':
        if (this.phase !== 'reveal' && this.phase !== 'skip') return false
        this.nextTurn()
        return true
      case 'end':
        if (this.phase === 'setup' || this.phase === 'over') return false
        this.finish()
        return true
      case 'again':
        if (this.phase !== 'over') return false
        Object.assign(this, { phase: 'setup', teams: [] })
        return true
      default:
        return false
    }
  }

  private isOnline = (id: string) => this.seats.online.includes(id)
  private here = (team = this.team) => this.teams[team]!.ids.filter(this.isOnline)
  private guessers = () => this.here().filter((id) => id !== this.giver)

  private role(id: string): GleicheWelleView['role'] {
    const team = this.teams.findIndex((t) => t.ids.includes(id))
    return team < 0 ? 'watcher' : team !== this.team ? 'other' : id === this.giver ? 'giver' : 'guesser'
  }

  /** Reacts to people who were removed or lost the connection. */
  private settle(seats: Seats) {
    this.seats = seats
    if (this.phase === 'setup' || this.phase === 'over') return
    for (const t of this.teams) t.ids = t.ids.filter((id) => seats.ids.includes(id))
    if (this.teams.filter((t) => t.ids.length).length < 2) return this.finish()
    if (this.phase === 'clue') {
      if (this.here().length < TEAM_MIN) this.skip('leer')
      else if (!this.isOnline(this.giver!)) this.deal()
    } else if (this.phase === 'guess') {
      const guessers = this.guessers()
      if (!guessers.length) this.skip('leer')
      else if (guessers.every((id) => this.confirmed.has(id))) this.reveal()
    }
  }

  private nextTurn() {
    const left = this.teams.flatMap((t, i) => (t.ids.length ? [i] : []))
    this.queue = this.queue.filter((i) => left.includes(i))
    if (!this.queue.length) {
      if (this.lap < this.turns) {
        this.lap++
        this.queue = left
      } else {
        const most = Math.max(...left.map((i) => this.teams[i]!.score))
        this.queue = left.filter((i) => this.teams[i]!.score === most)
        if (this.queue.length < 2) return this.finish()
        this.playoff = true
      }
    }
    this.team = this.queue.shift()!
    this.joker = null
    if (this.here().length < TEAM_MIN) this.skip('leer')
    else this.deal()
  }

  /** The next clue giver of the team gets a new number and topic. */
  private deal() {
    const team = this.teams[this.team]!
    this.giver = team.last = following(team.ids, team.last, this.isOnline)
    this.number = 1 + Math.floor(Math.random() * SCALE.length)
    this.ask()
  }

  /** The giver needs a clue for a new topic. */
  private ask() {
    this.topic = this.draw()
    Object.assign(this, { phase: 'clue', clue: null, problem: null, marker: null, removed: [], points: null, skipped: null })
    this.confirmed.clear()
    this.clock.start(CLUE_MS, () => this.skip('zeit'))
  }

  private draw() {
    const fresh = topics.filter((t) => !this.used.has(t.id))
    const oldest = () => this.used.order().flatMap((id) => topics.find((t) => t.id === id) ?? [])
    const topic = (fresh.length ? shuffled(fresh) : oldest())[0]!
    this.used.add(topic.id)
    return topic
  }

  private say(raw: unknown) {
    const text = Array.isArray(raw) && raw.length === 1 ? tidy(raw[0], CLUE_MAX) : null
    if (text === null) return false
    this.problem = objection(text, this.topic!)
    if (this.problem) return true
    this.clue = text
    this.phase = 'guess'
    this.clock.start(GUESS_MS, () => this.reveal())
    return true
  }

  private play(joker: Joker | undefined) {
    const { used } = this.teams[this.team]!
    if (!joker || this.joker || used.includes(joker)) return false
    // Without the giver nobody could type the second clue.
    if (joker === 'zweite' && !this.isOnline(this.giver!)) return false
    used.push(joker)
    this.joker = joker
    this.confirmed.clear()
    if (joker === 'zweite') this.ask()
    if (joker === 'schere') {
      this.removed = shuffled(SCALE.filter((n) => n !== this.number)).slice(0, 2)
      if (this.removed.includes(this.marker!)) this.marker = null
    }
    return true
  }

  private reveal() {
    const off = this.marker === null ? Infinity : Math.abs(this.marker - this.number)
    this.points = this.joker === 'risiko' ? (off ? -3 : 6) : off === 0 ? 3 : off === 1 ? 1 : off === 2 ? 0 : -2
    this.teams[this.team]!.score += this.points
    this.phase = 'reveal'
    this.clock.stop()
  }

  private skip(why: 'leer' | 'zeit') {
    Object.assign(this, { phase: 'skip', skipped: why, topic: null, clue: null, problem: null, marker: null, points: null, giver: null })
    this.clock.stop()
  }

  private finish() {
    this.clock.stop()
    this.confirmed.clear()
    Object.assign(this, { phase: 'over', topic: null, clue: null, problem: null, marker: null, points: null, giver: null, skipped: null })
  }
}
