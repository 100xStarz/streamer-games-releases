import { shuffled } from '../game.ts'
import type { Running, Seats, Timer } from '../game.ts'
import lines from './lines.json' with { type: 'json' }

export const WOLVES_MIN = 5
const MAX_WOLVES = 3
/** In the order of the deck. Wolves and villagers fill it up and are not listed here. */
export const SPECIALS = ['seherin', 'hexe', 'heiler', 'amor', 'jaeger', 'alte', 'depp', 'goethe', 'flugzeug'] as const
export type Special = (typeof SPECIALS)[number]
export type Role = 'werwolf' | 'dorf' | Special

/** Who is called at night, in this order. Amor and the couple only in the first one. */
const CALLS = ['amor', 'paar', 'heiler', 'werwolf', 'hexe', 'seherin', 'goethe'] as const
export type Call = (typeof CALLS)[number]

const STEP_MS = { amor: 25_000, paar: 8_000, heiler: 25_000, werwolf: 45_000, hexe: 30_000, seherin: 25_000, goethe: 25_000 }
/** No step is shorter, so a quick decision does not stand out. */
const STEP_MIN_MS = 8_000
const READ_MS = 4_000
const DEAL_MS = 45_000
const TALK_MS = 240_000
const EXTEND_MS = 60_000
const VOTE_MS = 60_000
const SHOT_MS = 20_000
const LAST_WORDS_MS = 15_000
const BREATH_MS = 600

const PRESETS: [number, Special][] = [[5, 'seherin'], [5, 'hexe'], [7, 'jaeger'], [8, 'goethe'], [8, 'flugzeug'], [9, 'amor'], [10, 'heiler']]

type Phase = 'setup' | 'deal' | 'night' | 'morning' | 'shot' | 'day' | 'vote' | 'result' | 'last' | 'over'
export type Winner = 'dorf' | 'wolf' | 'paar' | 'niemand'
type Cause = 'wolf' | 'poison' | 'vote' | 'hunter' | 'jet' | 'blast' | 'grief'

/** One thing that happened. Only the dead see these, and everyone at the end. */
export interface Entry {
  night: number
  what: Exclude<Call, 'paar'> | 'heilung' | 'gift' | 'tote' | 'jaeger' | 'flugzeug' | 'wahl'
  ids: string[]
}

export interface WerwoelfeView {
  phase: Phase
  night: number
  deck: { wolves: number; roles: Special[] }
  /** Setup: may the cards be dealt to the people who are here? */
  fits: boolean
  players: {
    id: string
    alive: boolean
    /** Your own role is in `me`, not here. */
    role: Role | null
    /** Confirmed the card, or has voted. */
    done: boolean
    votes: number | null
    /** A pardoned Dorfdepp. */
    voteless: boolean
  }[]
  /** Who the narrator is talking to. Says nothing about whether anyone is listening. */
  called: Call | null
  line: { id: string; n: number; age: number } | null
  /** At night only for those who are awake. */
  timer: Timer | null
  paused: boolean
  me: {
    role: Role
    alive: boolean
    lover: string | null
    rhyme: boolean
    powerless: boolean
    seen: { id: string; evil: boolean }[]
  } | null
  /** What you may do right now. */
  turn: {
    kind: Call | 'deal' | 'shot' | 'vote'
    picks: string[]
    max: number
    targets: string[]
    done: boolean
    /** Werwölfe: what the others in the pack want. */
    pack: { id: string; pick: string | null }[]
    hexe: { victim: string | null; canHeal: boolean; heal: boolean; canPoison: boolean } | null
  } | null
  tied: string[] | null
  /** Who died in this phase. */
  dead: string[]
  loser: string | null
  shot: { id: string; role: Role; picks: string[] } | null
  winner: Winner | null
  log: Entry[] | null
}

interface Player {
  id: string
  role: Role
  alive: boolean
  /** Removed by the host: out without a word. */
  gone: boolean
  /** Everyone may see the role. */
  shown: boolean
  voteless: boolean
}

/** A time in which some people may decide something. */
interface Turn {
  kind: NonNullable<WerwoelfeView['turn']>['kind']
  actors: string[]
  max: number
  targets(id: string): string[]
  picks: Map<string, string[]>
  done: Set<string>
  heal: boolean
  opened: number
  ms: number
  min: number
}

// Never repeats, so an app that hears a new number has a new line to play.
let lineNo = 0

export class Werwoelfe implements Running {
  private phase: Phase = 'setup'
  private seats: Seats
  private changed: () => void
  private deck: { wolves: number; roles: Special[] }
  private players: Player[] = []
  private night = 0
  private called: Call | null = null
  private line: { id: string; n: number; at: number } | null = null
  private turn: Turn | null = null
  private calls: Call[] = []
  private couple: string[] = []
  private potions = { heal: true, poison: true }
  private guarded: string | null = null
  private tonight = { victim: null as string | null, healed: false, poison: null as string | null }
  private rhyme: string | null = null
  private seen: { id: string; evil: boolean }[] = []
  /** Der Alte has already survived one attack. */
  private bitten = false
  private powerless = false
  private tied: string[] | null = null
  private totals: Map<string, number> | null = null
  private dead: string[] = []
  private loser: string | null = null
  private shooters: string[] = []
  private shot: { id: string; picks: string[] } | null = null
  private winner: Winner | null = null
  private log: Entry[] = []

  /** The only clock: what happens next, and when. */
  private due: { at: number; total: number; shown: boolean; run(): void } | null = null
  private timeout: ReturnType<typeof setTimeout> | undefined
  private pausedAt: number | null = null
  private skipped = 0

  constructor(seats: Seats, changed: () => void) {
    this.seats = seats
    this.changed = changed
    const n = seats.online.length
    this.deck = { wolves: n < 7 ? 1 : 2, roles: PRESETS.filter(([from]) => n >= from).map(([, role]) => role) }
    this.speak('willkommen')
  }

  view(id: string, seats: Seats): WerwoelfeView {
    this.settle(seats)
    const own = this.player(id)
    const over = this.phase === 'over'
    // Someone who still has a shot must not see the cards before it.
    const ghost = !!own && !own.alive && this.shot?.id !== id && !this.shooters.includes(id)
    const all = over || ghost
    const turn = this.turn?.actors.includes(id) ? this.turn : null
    const open = this.turn && (this.phase === 'deal' || this.phase === 'vote') ? this.turn : null
    const timed = this.due?.shown && (this.phase !== 'night' || turn)
    return {
      phase: this.phase,
      night: this.night,
      deck: { wolves: this.deck.wolves, roles: SPECIALS.filter((r) => this.deck.roles.includes(r)) },
      fits: this.fits(this.deck),
      players: this.players.map((p) => ({
        id: p.id,
        alive: p.alive,
        role: all || p.shown || (own?.role === 'werwolf' && p.role === 'werwolf' && p.id !== id) ? p.role : null,
        done: !!open && (open.kind === 'vote' ? open.picks.has(p.id) : open.done.has(p.id)),
        votes: this.totals?.get(p.id) ?? null,
        voteless: p.voteless,
      })),
      called: this.called,
      line: this.line && { id: this.line.id, n: this.line.n, age: Date.now() - this.line.at },
      timer: timed ? { total: this.due!.total, left: Math.max(0, this.due!.at - this.now()), running: this.pausedAt === null } : null,
      paused: this.pausedAt !== null,
      me: !own ? null : {
        role: own.role,
        alive: own.alive,
        lover: this.couple.includes(id) && (this.called !== 'amor') ? this.couple.find((x) => x !== id)! : null,
        rhyme: own.alive && this.rhyme === id && !['night', 'over'].includes(this.phase),
        powerless: this.powerless && own.role !== 'werwolf' && own.role !== 'dorf',
        seen: own.role === 'seherin' ? this.seen : [],
      },
      turn: turn && {
        kind: turn.kind,
        picks: turn.picks.get(id) ?? [],
        max: turn.max,
        targets: turn.targets(id),
        done: turn.done.has(id),
        pack: turn.kind === 'werwolf' ? turn.actors.filter((x) => x !== id).map((x) => ({ id: x, pick: turn.picks.get(x)?.[0] ?? null })) : [],
        hexe: turn.kind === 'hexe'
          ? { victim: this.potions.heal ? this.tonight.victim : null, canHeal: this.potions.heal, heal: turn.heal, canPoison: this.potions.poison }
          : null,
      },
      tied: this.tied,
      dead: this.dead,
      loser: this.loser,
      shot: this.shot && { ...this.shot, role: this.player(this.shot.id)!.role },
      winner: this.winner,
      log: all ? this.log : null,
    }
  }

  act(id: string, raw: unknown, seats: Seats): boolean {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (id === seats.hostId) {
      if (m.a === 'pause') return this.pauseOrGoOn()
      if (this.pausedAt === null && this.direct(m)) return true
    }
    const { turn } = this
    if (this.pausedAt !== null || !turn?.actors.includes(id) || turn.done.has(id)) return false
    const picks = turn.picks.get(id) ?? []
    switch (m.a) {
      case 'pick': {
        if (typeof m.id !== 'string' || !turn.targets(id).includes(m.id)) return false
        // A second click takes it back. One too many replaces the oldest.
        const next = picks.includes(m.id) ? picks.filter((x) => x !== m.id) : [...picks, m.id].slice(-turn.max)
        if (next.length) turn.picks.set(id, next)
        else turn.picks.delete(id)
        break
      }
      case 'heal':
        if (turn.kind !== 'hexe' || !this.potions.heal || !this.tonight.victim) return false
        turn.heal = !turn.heal
        break
      case 'done':
        if (turn.kind === 'vote' || turn.kind === 'werwolf' || turn.kind === 'paar') return false
        // Only Hexe and Flugzeugträger may decide for less than they could.
        if (turn.kind !== 'deal' && picks.length < turn.max && !(turn.kind === 'hexe' || (turn.kind === 'shot' && turn.max === 2))) return false
        turn.done.add(id)
        if (turn.kind === 'seherin') {
          this.seen = [...this.seen.filter((s) => s.id !== picks[0]), { id: picks[0]!, evil: this.player(picks[0])!.role === 'werwolf' }]
          turn.min = Math.max(turn.min, this.now() - turn.opened + READ_MS)
        }
        break
      default:
        return false
    }
    this.hurry()
    return true
  }

  stop() {
    clearTimeout(this.timeout)
    this.due = null
  }

  /** What only the host may do. */
  private direct(m: Record<string, unknown>): boolean {
    const { deck } = this
    switch (m.a) {
      case 'wolves':
        return (m.delta === 1 || m.delta === -1) && this.setDeck({ ...deck, wolves: deck.wolves + m.delta })
      case 'role': {
        const role = SPECIALS.find((r) => r === m.id)
        return !!role && this.setDeck({ ...deck, roles: deck.roles.includes(role) ? deck.roles.filter((r) => r !== role) : [...deck.roles, role] })
      }
      case 'deal':
        if (this.phase !== 'setup' || !this.fits(deck)) return false
        this.deal()
        return true
      case 'extend':
        if (this.phase !== 'day' || !this.due?.shown) return false
        this.due.at += EXTEND_MS
        this.due.total += EXTEND_MS
        this.arm()
        return true
      case 'openVote':
        if (this.phase !== 'day' || !this.due?.shown) return false
        this.startVote(null)
        return true
      case 'again':
        if (this.phase !== 'over') return false
        Object.assign(this, { phase: 'setup', players: [], night: 0, winner: null, line: null, dead: [], loser: null, log: [] })
        return true
      default:
        return false
    }
  }

  private setDeck(deck: { wolves: number; roles: Special[] }) {
    // People may have left since, so taking cards out is always possible.
    const size = (d: typeof deck) => d.wolves + d.roles.length
    if (this.phase !== 'setup' || deck.wolves < 1 || deck.wolves > MAX_WOLVES || (size(deck) > size(this.deck) && !this.fits(deck))) return false
    this.deck = deck
    return true
  }

  private fits(d: { wolves: number; roles: Special[] }) {
    const n = this.seats.online.length
    return n >= WOLVES_MIN && d.wolves * 2 < n && d.wolves + d.roles.length <= n
  }

  private player = (id: unknown) => this.players.find((p) => p.id === id)
  private alive = () => this.players.filter((p) => p.alive)
  private aliveIds = () => this.alive().map((p) => p.id)
  private isWolf = (id: string) => this.player(id)?.role === 'werwolf'

  // The clock

  /** Stands still during a pause. */
  private now = () => (this.pausedAt ?? Date.now()) - this.skipped

  private wait(ms: number, run: () => void, shown = false) {
    this.due = { at: this.now() + ms, total: ms, shown, run }
    this.arm()
  }

  private arm() {
    clearTimeout(this.timeout)
    if (!this.due || this.pausedAt !== null) return
    this.timeout = setTimeout(() => {
      const { run } = this.due!
      this.due = null
      run()
      this.changed()
    }, Math.max(0, this.due.at - this.now()))
  }

  private pauseOrGoOn() {
    if (this.pausedAt !== null) {
      this.skipped += Date.now() - this.pausedAt
      this.pausedAt = null
    } else if (this.due) this.pausedAt = Date.now()
    else return false
    this.arm()
    return true
  }

  // The narrator

  /** Starts a line, one of several if there are variants. Returns its length. */
  private speak(key: string) {
    const options = lines.filter((l) => l.id === key || l.id.startsWith(`${key}.`))
    const line = options[Math.floor(Math.random() * options.length)]!
    this.line = { id: line.id, n: ++lineNo, at: Date.now() }
    return line.ms + BREATH_MS
  }

  private say(key: string, then: () => void, extra = 0) {
    this.wait(this.speak(key) + extra, then)
  }

  // Decisions

  private open(kind: Turn['kind'], actors: string[], ms: number, close: (turn: Turn) => void, more: Partial<Pick<Turn, 'max' | 'targets' | 'min'>> = {}) {
    const turn: Turn = { kind, actors, max: 1, targets: () => [], picks: new Map(), done: new Set(), heal: false, opened: this.now(), ms, min: 0, ...more }
    this.turn = turn
    this.wait(ms, () => {
      this.turn = null
      close(turn)
    }, true)
  }

  /** Ends the turn early once everyone has decided, or takes that back. */
  private hurry() {
    const { turn, due } = this
    if (!turn || !due) return
    const here = turn.actors.filter((id) => this.seats.online.includes(id) && (turn.kind !== 'vote' || turn.targets(id).length))
    const ready = here.length > 0 && (
      turn.kind === 'vote' ? here.every((id) => turn.picks.has(id))
      : turn.kind === 'werwolf' ? !!this.agreed(turn)
      : here.every((id) => turn.done.has(id)))
    const at = turn.opened + (ready ? Math.min(turn.ms, Math.max(turn.min, this.now() - turn.opened)) : turn.ms)
    if (at === due.at) return
    due.at = at
    this.arm()
  }

  /** The victim if the whole pack wants the same one. Wolves who are offline do not block the others. */
  private agreed(turn: Turn) {
    const here = turn.actors.filter((id) => this.seats.online.includes(id))
    const [first, ...rest] = here.map((id) => turn.picks.get(id)?.[0])
    return first && rest.every((x) => x === first) ? first : null
  }

  /** Someone who was removed is out, without a trace. */
  private settle(seats: Seats) {
    this.seats = seats
    const left = this.players.filter((p) => !p.gone && !seats.ids.includes(p.id))
    for (const p of left) {
      p.alive = false
      p.gone = true
      this.shooters = this.shooters.filter((id) => id !== p.id)
      const { turn } = this
      if (!turn) continue
      turn.actors = turn.actors.filter((id) => id !== p.id)
      turn.picks.delete(p.id)
      for (const [id, picks] of turn.picks) {
        const rest = picks.filter((x) => x !== p.id)
        if (rest.length) turn.picks.set(id, rest)
        else turn.picks.delete(id)
      }
    }
    if (this.pausedAt !== null) return
    if ((this.phase === 'day' || this.phase === 'vote') && this.result()) this.finish()
    else this.hurry()
  }

  // The round

  private deal() {
    const { deck } = this
    const ids = this.seats.online
    const cards = shuffled<Role>([...Array(deck.wolves).fill('werwolf'), ...deck.roles, ...Array(ids.length - deck.wolves - deck.roles.length).fill('dorf')])
    this.players = ids.map((id, i) => ({ id, role: cards[i]!, alive: true, gone: false, shown: false, voteless: false }))
    Object.assign(this, {
      phase: 'deal', night: 0, couple: [], potions: { heal: true, poison: true }, guarded: null, rhyme: null, seen: [], bitten: false,
      powerless: false, tied: null, totals: null, dead: [], loser: null, shooters: [], shot: null, winner: null, log: [],
    })
    this.open('deal', ids, DEAL_MS, () => this.startNight(), { min: this.speak('rollen') })
  }

  private startNight() {
    this.night++
    Object.assign(this, { phase: 'night', dead: [], loser: null, tied: null, totals: null, rhyme: null, tonight: { victim: null, healed: false, poison: null } })
    const { roles } = this.deck
    this.calls = CALLS.filter((c) => c === 'werwolf' || (c === 'amor' || c === 'paar' ? this.night === 1 && roles.includes('amor') : roles.includes(c)))
    this.say(this.night === 1 ? 'erste-nacht' : 'nacht', () => this.nextCall())
  }

  /** Every role of the deck is called, whether anyone still answers or not. */
  private nextCall() {
    const call = this.calls.shift()
    this.called = call ?? null
    if (!call) return this.morning()
    const long = `${call}-erste`
    this.say(this.night === 1 && lines.some((l) => l.id === long) ? long : `${call}-wach`, () => this.answer(call))
  }

  private answer(call: Call) {
    const asleep = () => this.say(`${call}-schlaf`, () => this.nextCall())
    if (call === 'paar') return this.open('paar', this.couple.filter((id) => this.player(id)!.alive), STEP_MS.paar, asleep)
    const awake = this.alive().filter((p) => p.role === call)
    const able = call === 'werwolf' || (!this.powerless && (call !== 'hexe' || this.potions.heal || this.potions.poison))
    if (!awake.length || !able) return this.wait(STEP_MIN_MS + Math.random() * 12_000, asleep)
    this.open(call, awake.map((p) => p.id), STEP_MS[call], (turn) => {
      this.decide(call, turn)
      asleep()
    }, { min: STEP_MIN_MS, max: call === 'amor' ? 2 : 1, targets: (id) => this.targets(call, id) })
  }

  private targets(call: Exclude<Call, 'paar'>, id: string) {
    const ids = this.aliveIds()
    switch (call) {
      case 'amor': return ids
      case 'heiler': return ids.filter((x) => x !== this.guarded)
      case 'werwolf': return ids.filter((x) => !this.isWolf(x))
      case 'hexe': return this.potions.poison ? ids.filter((x) => x !== id) : []
      default: return ids.filter((x) => x !== id)
    }
  }

  private decide(call: Exclude<Call, 'paar'>, turn: Turn) {
    const [actor] = turn.actors
    // Removed in the middle of their own turn.
    if (!actor) return
    // What nobody confirmed does not count.
    const picks = turn.done.has(actor) ? (turn.picks.get(actor) ?? []) : []
    const [pick = null] = picks
    const note = (what: Entry['what'], ids: string[]) => ids.length && this.log.push({ night: this.night, what, ids })
    switch (call) {
      case 'amor':
        this.couple = picks.length === 2 ? picks : shuffled(this.aliveIds()).slice(0, 2)
        return note('amor', this.couple)
      case 'heiler':
        this.guarded = pick
        return note('heiler', picks)
      case 'werwolf':
        this.tonight.victim = this.agreed(turn)
        return this.log.push({ night: this.night, what: 'werwolf', ids: this.tonight.victim ? [this.tonight.victim] : [] })
      case 'hexe':
        if (!turn.done.has(actor)) return
        if (turn.heal && this.tonight.victim) {
          this.tonight.healed = true
          this.potions.heal = false
          note('heilung', [this.tonight.victim])
        }
        if (pick) {
          this.tonight.poison = pick
          this.potions.poison = false
          note('gift', picks)
        }
        return
      case 'goethe':
        this.rhyme = pick
        return note('goethe', picks)
      case 'seherin':
        return note('seherin', picks)
    }
  }

  private morning() {
    this.phase = 'morning'
    this.say('morgen', () => {
      const { victim, healed, poison } = this.tonight
      const guarded = this.deck.roles.includes('heiler') && this.log.some((e) => e.night === this.night && e.what === 'heiler' && e.ids[0] === victim)
      this.dying(() => {
        if (victim && !healed && !guarded) {
          if (this.player(victim)!.role === 'alte' && !this.bitten && !this.powerless) this.bitten = true
          else this.kill(victim, 'wolf')
        }
        if (poison) this.kill(poison, 'poison')
      })
      const n = this.dead.length
      this.log.push({ night: this.night, what: 'tote', ids: this.dead })
      this.say(`tote-${n > 2 ? 'viele' : n}`, () => this.goOn(() => this.startDay()), n ? 2_000 : 0)
    })
  }

  /** Collects everyone who dies in here, for the screen. */
  private dying(run: () => void) {
    const before = this.aliveIds()
    run()
    this.dead = before.filter((id) => !this.player(id)!.alive)
  }

  private kill(id: string, cause: Cause) {
    const p = this.player(id)
    if (!p?.alive) return
    p.alive = false
    const able = !this.powerless
    if (p.role === 'alte' && ['vote', 'poison', 'hunter'].includes(cause)) this.powerless = true
    if (able && ((p.role === 'jaeger' && cause !== 'poison') || (p.role === 'flugzeug' && cause === 'wolf'))) this.shooters.push(id)
    if (this.couple.includes(id)) for (const x of this.couple) this.kill(x, 'grief')
    if (able && p.role === 'flugzeug' && cause === 'vote') {
      p.shown = true
      const left = this.aliveIds()
      for (const x of shuffled(left).slice(0, Math.min(3, Math.max(1, Math.floor(left.length / 2))))) this.kill(x, 'blast')
    }
  }

  /** First the last shots, then the winner, then `next`. */
  private goOn(next: () => void) {
    const id = this.shooters.shift()
    if (!id || !this.alive().length) {
      this.shooters = []
      this.shot = null
      return this.result() ? this.finish() : next()
    }
    const p = this.player(id)!
    const hunter = p.role === 'jaeger'
    p.shown = true
    this.phase = 'shot'
    this.dead = []
    this.shot = { id, picks: [] }
    this.say(hunter ? 'jaeger-schuss' : 'flugzeug-start', () =>
      this.open('shot', p.gone ? [] : [id], SHOT_MS, (turn) => {
        const picks = turn.done.has(id) ? (turn.picks.get(id) ?? []) : []
        this.shot = { id, picks }
        this.dying(() => {
          for (const x of picks) if (hunter || this.isWolf(x)) this.kill(x, hunter ? 'hunter' : 'jet')
        })
        if (picks.length) this.log.push({ night: this.night, what: hunter ? 'jaeger' : 'flugzeug', ids: picks })
        this.say(this.dead.length ? 'schuss-treffer' : 'schuss-daneben', () => this.goOn(next), 2_000)
      }, { max: hunter ? 1 : 2, targets: () => this.aliveIds() }))
  }

  private startDay() {
    this.phase = 'day'
    this.say('diskussion', () => this.wait(TALK_MS, () => this.startVote(null), true))
  }

  private startVote(tied: string[] | null) {
    Object.assign(this, { phase: 'vote', tied, totals: null, dead: [] })
    this.say(tied ? 'stichwahl' : 'abstimmung', () => {
      const voters = this.alive().filter((p) => !p.voteless).map((p) => p.id)
      this.open('vote', voters, VOTE_MS, (turn) => this.count(turn), {
        targets: (id) => this.alive()
          .filter((p) => p.id !== id && !p.voteless && (!tied || tied.includes(p.id)) && !(this.couple.includes(id) && this.couple.includes(p.id)))
          .map((p) => p.id),
      })
    })
  }

  private count(turn: Turn) {
    const votes = [...turn.picks.values()].map(([id]) => id!)
    const totals = Map.groupBy(votes, (id) => id)
    this.totals = new Map(this.aliveIds().map((id) => [id, totals.get(id)?.length ?? 0]))
    const most = Math.max(...this.totals.values())
    const top = votes.length ? this.aliveIds().filter((id) => this.totals!.get(id) === most) : []
    const again = this.tied !== null
    this.phase = 'result'
    this.tied = top.length > 1 ? top : null
    if (!top.length) return this.say('keine-wahl', () => this.startNight())
    if (top.length > 1) return this.say(again ? 'wieder-gleich' : 'gleichstand', () => (again ? this.startNight() : this.startVote(top)), 2_500)
    this.loser = top[0]!
    this.say('ergebnis', () => this.judge(this.loser!), 2_500)
  }

  private judge(id: string) {
    const p = this.player(id)!
    if (p.role === 'depp' && p.alive && !this.powerless) {
      p.shown = p.voteless = true
      return this.say('depp', () => this.startNight(), 1_000)
    }
    this.phase = 'last'
    this.say('letzte-worte', () => this.wait(LAST_WORDS_MS, () => {
      this.phase = 'result'
      this.totals = null
      this.dying(() => this.kill(id, 'vote'))
      this.log.push({ night: this.night, what: 'wahl', ids: this.dead })
      // Only a Flugzeugträger is shown by this.
      this.say(p.shown ? 'flugzeug-rache' : 'scheiterhaufen', () => this.goOn(() => this.startNight()), 2_000)
    }, true))
  }

  private result(): Winner | null {
    const alive = this.alive()
    const wolves = alive.filter((p) => p.role === 'werwolf').length
    if (!alive.length) return 'niemand'
    if (!wolves) return 'dorf'
    if (wolves === alive.length) return 'wolf'
    if (alive.length === 2) return alive.every((p) => this.couple.includes(p.id)) ? 'paar' : 'wolf'
    return null
  }

  private finish() {
    clearTimeout(this.timeout)
    Object.assign(this, { phase: 'over', due: null, turn: null, called: null, tied: null, totals: null, loser: null, dead: [], winner: this.result() })
    this.speak(`sieg-${this.winner}`)
  }
}
