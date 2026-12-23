import type { Html } from '../ui/dom.ts'
import type { SoundName } from '../ui/sounds.ts'
import type { Table } from '../ui/table.ts'

export interface Seats {
  /** Null after the host removed the director, until someone else is appointed. */
  directorId: string | null
  hostId: string
  /** Everyone at the table in seat order, the director included. */
  ids: string[]
  /** Those of them who are connected. */
  online: string[]
}

/** A clock as sent to the players. They count down on their own, `left` is in ms when the message was sent. */
export interface Timer {
  total: number
  left: number
  running: boolean
}

/** Which questions were already asked. Lives on the host's PC. */
export interface UsedQuestions {
  has(id: string): boolean
  add(id: string): void
  /** All of them, the one asked longest ago first. */
  order(): string[]
}

/** Something the host can choose before the start. */
export interface Topic {
  id: string
  name: string
  /** Heading it stands under. Empty for the preselected one, which stands alone. */
  group: string
  /** Questions not asked yet, and how many there are. */
  left: number
  total: number
}

/** A running game. Exists only in the host's app. */
export interface Running {
  /** What this one player may see. Must never contain an unrevealed answer unless `id` is the director. */
  view(id: string, seats: Seats): unknown
  /** Applies an action if this player may do it now. Returns whether anything changed. */
  act(id: string, action: unknown, seats: Seats): boolean
  /** The director is gone, so clocks have to stop. */
  pause?(): void
  /** The game was closed, so nothing may go on by itself. */
  stop?(): void
}

export interface Game {
  id: string
  title: string
  tagline: string
  /** Address of the 2:3 cover picture. */
  cover: string
  /** Runs itself: nobody is the director, everyone plays. */
  undirected?: true
  /** If it needs more people than the lobby does. */
  min?: number
  /** The first one is preselected. */
  topics?(used: UsedQuestions): Topic[]
  /** `changed` sends the new state to everyone, for games that go on when a clock runs out. */
  start(used: UsedQuestions, seats: Seats, topicId: string | null, changed: () => void): Running
  screen(view: unknown, table: Table): Html
  /** Sounds follow the state, so everyone hears them, whoever pressed the button. */
  /** The line the narrator is saying. A new `n` is a new line, `age` is how long ago it began. */
  line?(view: unknown): { n: number; url: string; age: number } | null
  sound?(before: unknown, after: unknown, you: string): SoundName | null
}

export function shuffled<T>(items: T[]) {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j]!, list[i]!]
  }
  return list
}
