import type { Running, Seats, Timer, UsedQuestions } from '../game.ts'
import { Clock, drawQuestion, withoutDirector } from '../shared.ts'
import { drawn, isBlank, packed, visible } from './ink.ts'
import bank from './questions.json' with { type: 'json' }

export const SUBJECTS = ['Deutsch', 'Mathe', 'Sachunterricht', 'Naturwissenschaften'] as const
export const GRADES = 13
export const QUESTIONS = GRADES * SUBJECTS.length
export const LIVES = 3
export const SPIES = 2
/** Without the director. */
export const PLAYERS_MIN = 2
export const FINALE_QUESTIONS = 20
const WRITE_MS = 60_000
/** Strokes that were on their way when the time ran out. */
const GRACE_MS = 500
const CLASS_MS = 2_600
const FINALE_MS = 120_000
/** How often the director gets a changed canvas. */
const REFRESH_MS = 2_000

interface Question {
  id: string
  question: string
  answer: string
  accepted: string[]
}
export interface Bank {
  questions: (Question & { grade: number; subject: string })[]
  finale: Question[]
}

export interface PupilView {
  id: string
  lives: number
  /** How often they may still look at somebody else's canvas. */
  spies: number
  out: boolean
  done: boolean
  /** They drew something a moment ago. What it is, only the director may know. */
  writing: boolean
  /** While the answers are marked. Null before the director has decided, or without an answer. */
  mark: 'right' | 'wrong' | null
  /** The name of the picture with their canvas: for the director at any time, for everyone once the writing is over. */
  sheet: string | null
  /** Only for the director: on whom they looked at this question. */
  peeked: string[]
}

export interface FinaleView {
  step: 'ready' | 'run' | 'done'
  /** Null when nobody who is left is online. */
  turn: string | null
  /** The answers of this finalist, true for right. */
  results: boolean[]
  players: { id: string; right: number; played: boolean }[]
}

export interface EingeschultView {
  phase: 'setup' | 'class' | 'question' | 'marking' | 'finale' | 'over'
  directorId: string | null
  fits: boolean
  number: number
  grade: number
  subject: string
  question: { text: string } | null
  /** Only for the director. */
  answer: { text: string; accepted: string[] } | null
  /** For everyone, once the director has written it on the chalkboard. */
  solution: string | null
  timer: Timer | null
  /** The time is over, and the last strokes are coming in. */
  closed: boolean
  pupils: PupilView[]
  /** The name of the picture with the own canvas, to go on with. A new name means: take it from there. */
  mine: string | null
  /** What you copied: the canvases as they were when you looked. */
  peeks: { id: string; sheet: string }[]
  /** Who looked at somebody's canvas last. A new `n` is a new look. */
  spied: { id: string; n: number } | null
  /** The next step is the finale. */
  last: boolean
  finale: FinaleView | null
  /** Higher is better. Finalists have a number of right answers, the others the question that put them out. */
  ranking: { id: string; score: number; right: number | null; out: number | null }[]
}

interface Picture { name: string; data: string }

interface Pupil {
  id: string
  /** Before this question. The mark of this question comes on top. */
  sixes: number
  spies: number
  /** The question that put them out. */
  out: number | null
  done: boolean
  writing: boolean
  /** They drew since the director got the last picture. */
  fresh: boolean
  strokes: string[]
  /** Names the own canvas. Strokes for another name are too late. */
  own: string
  sheet: Picture | null
  peeks: (Picture & { id: string })[]
  /** How many Spicker they used on this question. */
  looked: number
  /** They were still in when the writing ended. */
  marked: boolean
  mark: PupilView['mark']
  /** Kicked or now the director. */
  gone: boolean
}

/** Says nothing about whose canvas it is. */
const secret = () => crypto.randomUUID()

export class Eingeschult implements Running {
  private used: UsedQuestions
  private bank: Bank
  private clock: Clock
  /** Brings the changed canvases to the director. */
  private beat: Clock
  /** Without a director: what was left on the clock. */
  private held: number | null = null
  private phase: EingeschultView['phase'] = 'setup'
  private number = 0
  private question: Question | null = null
  private solved = false
  private closed = false
  private pupils: Pupil[] = []
  private spied: EingeschultView['spied'] = null
  private looks = 0
  private finale: { step: FinaleView['step']; turn: string | null; results: Map<string, boolean[]>; played: Set<string>; asked: Set<string> } | null = null

  constructor(used: UsedQuestions, changed: () => void, questions: Bank = bank) {
    this.used = used
    this.bank = questions
    this.clock = new Clock(changed)
    this.beat = new Clock(changed)
  }

  view(id: string, seats: Seats): EingeschultView {
    this.settle(seats)
    const { phase, question, finale, closed } = this
    const isDirector = id === seats.directorId
    const me = this.pupil(id)
    const marking = phase === 'marking'
    const results = finale?.turn ? finale.results.get(finale.turn)! : []
    return {
      phase,
      directorId: seats.directorId,
      fits: withoutDirector(seats).online.length >= PLAYERS_MIN,
      number: this.number,
      grade: this.grade,
      subject: this.subject,
      question: question && { text: question.question },
      answer: isDirector && question ? { text: question.answer, accepted: question.accepted } : null,
      solution: this.solved && question ? question.answer : null,
      timer: this.held === null || closed || !['question', 'finale'].includes(phase) ? this.clock.timer : { total: this.total, left: this.held, running: false },
      closed,
      pupils: this.here.map((p) => ({
        id: p.id, lives: LIVES - this.sixes(p), spies: p.spies, out: this.isOut(p), done: p.done, writing: p.writing,
        mark: marking ? p.mark : null,
        sheet: (marking || (isDirector && phase === 'question')) && p.sheet ? p.sheet.name : null,
        peeked: isDirector ? p.peeks.map((x) => x.id) : [],
      })),
      mine: me && phase === 'question' && !this.isOut(me) ? me.own : null,
      peeks: me && phase === 'question' ? me.peeks.map((x) => ({ id: x.id, sheet: x.name })) : [],
      spied: this.spied,
      last: marking && (this.number === QUESTIONS || this.here.filter((p) => !this.isOut(p)).length < 2),
      finale: finale && {
        step: finale.step,
        turn: finale.turn,
        results,
        players: this.finalists.map((p) => ({ id: p.id, right: finale.results.get(p.id)!.filter(Boolean).length, played: finale.played.has(p.id) })),
      },
      ranking: phase === 'over' ? this.ranking() : [],
    }
  }

  pictures(id: string, { directorId }: Seats): Picture[] {
    const me = this.pupil(id)
    const sheets = this.phase === 'marking' || (this.phase === 'question' && id === directorId) ? this.here.flatMap((p) => p.sheet ?? []) : []
    return this.phase === 'question' && me ? [{ name: me.own, data: packed(me.strokes) }, ...me.peeks] : sheets
  }

  act(id: string, raw: unknown, seats: Seats): boolean | 'director' {
    if (typeof raw !== 'object' || raw === null) return false
    const m = raw as Record<string, unknown>
    this.settle(seats)
    if (id === seats.directorId) return this.direct(m, seats)
    const me = this.pupil(id)
    if (!me || this.phase !== 'question' || this.isOut(me)) return false
    switch (m.a) {
      case 'draw': {
        const strokes = m.id === me.own && !me.done ? drawn(me.strokes, m.text) : null
        if (!strokes) return false
        const begins = !me.writing
        Object.assign(me, { strokes, fresh: true, writing: true })
        if (!this.closed && !this.beat.left) this.beat.start(REFRESH_MS, () => this.refresh(), false)
        return begins
      }
      case 'done':
      case 'goon':
        if (this.closed || me.done === (m.a === 'done')) return false
        me.done = !me.done
        me.writing = false
        this.check(seats)
        return true
      case 'spy': {
        const other = this.pupil(m.id)
        if (this.closed || me.done || !me.spies || !other || other === me || this.isOut(other)) return false
        me.spies--
        me.looked++
        me.peeks.push({ id: other.id, name: secret(), data: packed(visible(other.strokes)) })
        this.spied = { id, n: ++this.looks }
        return true
      }
      default:
        return false
    }
  }

  pause() {
    if (this.held !== null || !this.ticks()) return
    this.held = this.clock.left
    this.clock.stop()
    this.beat.stop()
    this.publish()
    // What a player drew while the news was on its way is lost, so they go on from what is here.
    for (const p of this.pupils) Object.assign(p, { own: secret(), writing: false })
  }

  stop() {
    this.clock.stop()
    this.beat.stop()
  }

  private direct(m: Record<string, unknown>, seats: Seats): boolean {
    const { phase, finale } = this
    const open = phase === 'question' && !this.closed
    switch (m.a) {
      case 'begin': {
        const { online } = withoutDirector(seats)
        if (phase !== 'setup' || online.length < PLAYERS_MIN) return false
        this.pupils = online.map((id) => ({
          id, sixes: 0, spies: SPIES, out: null, done: false, writing: false, fresh: false, strokes: [], own: secret(), sheet: null, peeks: [], looked: 0, marked: false, mark: null, gone: false,
        }))
        this.forward()
        return true
      }
      case 'next':
        if (phase === 'finale' && finale!.step !== 'run') {
          if (finale!.step === 'ready' && finale!.turn) return false
          this.nextFinalist(seats)
          return true
        }
        if (phase !== 'marking' || this.here.some((p) => p.marked && !p.mark)) return false
        this.commit()
        if (this.number === QUESTIONS || this.here.filter((p) => !this.isOut(p)).length < 2) this.startFinale(seats)
        else this.forward()
        return true
      case 'close':
        if (!open) return false
        this.close()
        return true
      case 'mark': {
        const p = this.pupil(m.id)
        const mark = m.value === 1 ? 'right' : m.value === 0 ? 'wrong' : null
        if (phase !== 'marking' || !p?.marked || !mark || p.mark === mark) return false
        p.mark = mark
        this.count()
        return true
      }
      case 'solve':
        if (phase !== 'marking' || this.solved) return false
        this.solved = true
        return true
      case 'strike':
        if (phase !== 'question' && phase !== 'marking') return false
        for (const p of this.pupils) p.spies += p.looked
        this.ask()
        return true
      case 'life': {
        const p = this.pupil(m.id)
        if (!['class', 'question', 'marking'].includes(phase) || !p || (m.delta !== 1 && m.delta !== -1)) return false
        const sixes = this.sixes(p) - m.delta
        if (sixes < 0 || sixes > LIVES) return false
        p.sixes = sixes - (p.mark === 'wrong' ? 1 : 0)
        this.count()
        this.check(seats)
        return true
      }
      case 'finale':
        if (!['class', 'question', 'marking'].includes(phase)) return false
        this.commit()
        this.startFinale(seats)
        return true
      case 'go':
        if (finale?.step !== 'ready' || !finale.turn) return false
        finale.step = 'run'
        this.askFinalist()
        this.tick(FINALE_MS)
        return true
      case 'right':
      case 'wrong': {
        if (finale?.step !== 'run') return false
        const results = finale.results.get(finale.turn!)!
        results.push(m.a === 'right')
        if (results.length === FINALE_QUESTIONS) this.endTurn()
        else this.askFinalist()
        return true
      }
      case 'end':
        if (phase === 'setup' || phase === 'over') return false
        this.commit()
        this.finish()
        return true
      case 'again':
        if (phase !== 'over') return false
        Object.assign(this, { phase: 'setup', pupils: [], number: 0, finale: null, spied: null })
        return true
      default:
        return false
    }
  }

  private get grade() { return Math.max(1, Math.ceil(this.number / SUBJECTS.length)) }
  private get subject() { return SUBJECTS[(Math.max(1, this.number) - 1) % SUBJECTS.length]! }
  private get here() { return this.pupils.filter((p) => !p.gone) }
  private get finalists() { return this.here.filter((p) => this.finale?.results.has(p.id)) }
  private get total() { return this.phase === 'finale' ? FINALE_MS : WRITE_MS }
  private pupil = (id: unknown) => this.pupils.find((p) => p.id === id && !p.gone)
  private sixes = (p: Pupil) => Math.max(0, Math.min(LIVES, p.sixes + (p.mark === 'wrong' ? 1 : 0)))
  private isOut = (p: Pupil) => this.sixes(p) === LIVES
  private ticks = () => this.phase === 'class' || this.phase === 'question' || this.finale?.step === 'run'

  private settle(seats: Seats) {
    const { directorId, ids, online } = seats
    for (const p of this.pupils) if (p.id === directorId || !ids.includes(p.id)) p.gone = true
    if (!directorId || !online.includes(directorId)) return
    if (this.held !== null) {
      const left = this.held
      this.held = null
      this.tick(left)
    }
    this.check(seats)
    const turn = this.finale?.turn
    if (this.phase !== 'finale' || !this.finale) return
    // Somebody offline waits until everyone else has played, but a running turn goes on.
    if (turn && !this.pupil(turn)) this.nextFinalist(seats)
    else if (this.finale.step === 'ready' && !(turn && online.includes(turn))) this.finale.turn = this.waiting(seats)
  }

  /** Starts the clock for whatever is going on. */
  private tick(ms: number) {
    if (this.phase === 'class') this.clock.start(ms, () => this.ask(), false)
    else if (this.phase === 'finale') this.clock.start(ms, () => this.endTurn(), true, FINALE_MS)
    else if (this.closed) this.clock.start(ms, () => this.collect(), false)
    else this.clock.start(ms, () => this.close(), true, WRITE_MS)
  }

  /** Everyone who could still write is finished. */
  private check({ online }: Seats) {
    if (this.phase !== 'question' || this.closed) return
    const writers = this.here.filter((p) => !this.isOut(p) && online.includes(p.id))
    if (writers.length && writers.every((p) => p.done)) this.close()
  }

  private forward() {
    this.number++
    if (this.number % SUBJECTS.length !== 1) return this.ask()
    this.clear('class')
    this.question = null
    this.tick(CLASS_MS)
  }

  private ask() {
    this.question = drawQuestion(this.bank.questions.filter((q) => q.grade === this.grade && q.subject === this.subject), this.used)
    this.clear('question')
    this.tick(WRITE_MS)
  }

  private close() {
    this.closed = true
    this.beat.stop()
    this.tick(GRACE_MS)
  }

  /** The writing is over: everyone gets all canvases. */
  private collect() {
    this.publish()
    Object.assign(this, { phase: 'marking', closed: false })
    for (const p of this.here) {
      Object.assign(p, { done: false, writing: false, peeks: [], marked: !this.isOut(p) })
      // Before the mark, because that can put them out.
      if (p.marked && !p.sheet) p.sheet = { name: secret(), data: '' }
      if (!p.marked) p.sheet = null
      else if (isBlank(p.strokes)) p.mark = 'wrong'
    }
    this.count()
  }

  private publish() {
    for (const p of this.pupils) {
      if (p.fresh) p.sheet = { name: secret(), data: packed(visible(p.strokes)) }
      p.fresh = false
    }
  }

  private refresh() {
    for (const p of this.pupils) p.writing = p.fresh
    this.publish()
    if (this.pupils.some((p) => p.writing)) this.beat.start(REFRESH_MS, () => this.refresh(), false)
  }

  /** Remembers which question put somebody out. Marks and lives can change until the next one. */
  private count() {
    for (const p of this.pupils) p.out = this.isOut(p) ? (p.out ?? this.number) : null
  }

  private commit() {
    for (const p of this.pupils) Object.assign(p, { sixes: this.sixes(p), mark: null })
    this.count()
  }

  private clear(phase: EingeschultView['phase']) {
    this.stop()
    Object.assign(this, { phase, solved: false, closed: false, held: null, spied: null })
    for (const p of this.pupils) Object.assign(p, { done: false, writing: false, fresh: false, strokes: [], own: secret(), sheet: null, peeks: [], looked: 0, marked: false, mark: null })
    this.count()
  }

  private startFinale(seats: Seats) {
    this.clear('finale')
    this.question = null
    const left = this.here.filter((p) => !this.isOut(p))
    const latest = Math.max(...this.here.map((p) => p.out ?? 0))
    const finalists = left.length ? left : this.here.filter((p) => p.out === latest)
    this.finale = { step: 'done', turn: null, results: new Map(finalists.map((p) => [p.id, []])), played: new Set(), asked: new Set() }
    this.nextFinalist(seats)
  }

  /** The next one in seat order who has not played, as long as anyone is online. */
  private waiting = ({ online }: Seats) => {
    const { played } = this.finale!
    return this.finalists.find((p) => online.includes(p.id) && !played.has(p.id))?.id ?? null
  }

  private nextFinalist(seats: Seats) {
    const finale = this.finale!
    this.clock.stop()
    this.question = null
    // Pressed once more, it goes on without those who are offline.
    const without = finale.step === 'ready' && !finale.turn
    Object.assign(finale, { step: 'ready', turn: this.waiting(seats) })
    if (!finale.turn && (without || this.finalists.every((p) => finale.played.has(p.id)))) this.finish()
  }

  private askFinalist() {
    const { asked } = this.finale!
    const fresh = this.bank.finale.filter((q) => !asked.has(q.id))
    this.question = drawQuestion(fresh.length ? fresh : this.bank.finale, this.used)
    asked.add(this.question.id)
  }

  private endTurn() {
    this.clock.stop()
    this.question = null
    this.finale!.step = 'done'
    this.finale!.played.add(this.finale!.turn!)
  }

  private finish() {
    this.clear('over')
    this.question = null
  }

  private ranking(): EingeschultView['ranking'] {
    return this.here.map((p) => {
      const results = this.finale?.results.get(p.id)
      const right = results ? results.filter(Boolean).length : null
      return { id: p.id, right, out: p.out, score: results ? QUESTIONS * 2 + right! : (p.out ?? QUESTIONS * 2) }
    })
  }
}
