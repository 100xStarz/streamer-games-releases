import { shuffled } from './game.ts'
import type { Seats, Timer } from './game.ts'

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

/** The next one after `last` who can play, in a circle. */
export function following(ids: string[], last: string | null, can: (id: string) => boolean) {
  const at = ids.indexOf(last ?? '') + 1
  return [...ids.slice(at), ...ids.slice(0, at)].find(can) ?? null
}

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
