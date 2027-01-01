import { shuffled } from './game.ts'
import type { Seats, Timer, UsedQuestions } from './game.ts'

/** The one clock of a game that runs itself. Starting it again replaces what was due. */
export class Clock {
  private changed: () => void
  private due: { at: number; total: number; shown: boolean } | null = null
  private timeout: ReturnType<typeof setTimeout> | undefined
  constructor(changed: () => void) {
    this.changed = changed
  }

  start(ms: number, run: () => void, shown = true, total = ms) {
    this.stop()
    this.due = { at: Date.now() + ms, total, shown }
    this.timeout = setTimeout(() => {
      this.due = null
      run()
      this.changed()
    }, ms)
  }

  stop() {
    clearTimeout(this.timeout)
    this.due = null
  }

  get left() {
    return this.due ? Math.max(0, this.due.at - Date.now()) : 0
  }

  get timer(): Timer | null {
    return this.due?.shown ? { total: this.due.total, left: this.left, running: true } : null
  }
}

/** Typed text from a player, or null if it is not text or too long. */
export function tidy(raw: unknown, max: number) {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\s+/g, ' ').trim()
  return text.length > max ? null : text
}

/** For comparing words: no capitals, ä is a, ß is ss. */
export const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss')

/** Some question of these that was never asked, or else the one asked longest ago. */
export function drawQuestion<Q extends { id: string }>(list: Q[], used: UsedQuestions): Q {
  const fresh = list.filter((q) => !used.has(q.id))
  const question = (fresh.length ? shuffled(fresh) : used.order().flatMap((id) => list.find((q) => q.id === id) ?? []))[0]!
  used.add(question.id)
  return question
}

/** The next one after `last` who can play, in a circle. */
export function following(ids: string[], last: string | null, can: (id: string) => boolean) {
  const at = ids.indexOf(last ?? '') + 1
  return [...ids.slice(at), ...ids.slice(0, at)].find(can) ?? null
}

/** The director sets up the teams like a host, and is not one of the people to share out. */
export const withoutDirector = ({ directorId, hostId, ids, online }: Seats): Seats => ({
  directorId, hostId: directorId ?? hostId, ids: ids.filter((id) => id !== directorId), online: online.filter((id) => id !== directorId),
})

/** How a game with a director can be played. */
export const MODES = ['alle', 'teams'] as const
export type Mode = (typeof MODES)[number]

export const TEAM_NAMES = ['Blau', 'Rot', 'Grün', 'Gelb']

export interface TeamsView {
  /** Who is in which team, as many lists as there are teams. */
  lists: string[][]
  free: string[]
}

/** Who plays with whom, chosen before the start. */
export class Teams {
  private count = 2
  private of = new Map<string, number>()

  view = (ids: string[]): TeamsView => ({
    lists: Array.from({ length: this.count }, (_, team) => ids.filter((id) => this.of.get(id) === team)),
    free: ids.filter((id) => !this.of.has(id)),
  })

  /** Everyone has a team, and every team has enough people. */
  fits(ids: string[], min: number) {
    const { lists, free } = this.view(ids)
    return !free.length && lists.every((list) => list.length >= min)
  }

  act(id: string, m: Record<string, unknown>, { hostId, ids, online }: Seats): boolean {
    const isHost = id === hostId
    switch (m.a) {
      case 'team': {
        const { id: who, value } = m
        if (typeof who !== 'string' || !ids.includes(who) || (who !== id && !isHost)) return false
        if (!Number.isInteger(value) || (value as number) < 0 || (value as number) >= this.count || this.of.get(who) === value) return false
        this.of.set(who, value as number)
        return true
      }
      case 'teams':
        if (!isHost || ![2, 3, 4].includes(m.value as number)) return false
        this.count = m.value as number
        for (const [who, team] of this.of) if (team >= this.count) this.of.delete(who)
        return true
      case 'split':
        if (!isHost) return false
        this.of = new Map(shuffled(online).map((who, i) => [who, i % this.count]))
        return true
      default:
        return false
    }
  }
}
