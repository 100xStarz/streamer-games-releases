import type { TeamsView } from '../games/shared.ts'

/** What a button in the setup sends, as its data-* values. */
export type Send = Record<string, string | undefined>

/** The parts of a setup that a person can change, whatever the game. */
export interface Setup {
  phase?: string
  places?: Places
  setup?: { places?: Places; played?: string[] } | TeamsView | null
  teams?: TeamsView | unknown[]
  mode?: string
  modes?: string[]
  rounds?: number
  limit?: number
  turns?: number
  chosen?: string[]
  deck?: { wolves: number; roles: string[] }
}
type Places = ({ id: string; by: string | null } | null)[]

/** One choice this player made: what takes it back, and whether that still works. */
export interface Choice {
  undo: Send[]
  fits(now: Setup, online: number): boolean
}

const placesOf = (g: Setup) => g.places ?? (g.setup && 'places' in g.setup ? g.setup.places : null) ?? []
const listsOf = (g: Setup) => [g.setup, g.teams].flatMap((x) => (x && 'lists' in x ? x.lists : []))

const settings: Record<string, (g: Setup) => string | number | undefined> = {
  mode: (g) => g.mode,
  rounds: (g) => g.rounds,
  limit: (g) => g.limit,
  turns: (g) => g.turns,
  places: (g) => g.places?.length,
  teams: (g) => listsOf(g).length,
}

/** Whether Werwölfe takes one more card, see fits() in its rules. */
const roomFor = ({ deck }: Setup, online: number, wolf: number) =>
  online >= 5 && (deck!.wolves + wolf) * 2 < online && deck!.wolves + deck!.roles.length < online

/** Null for everything that cannot be taken back, like mixing, or that changes nothing. */
export function choiceOf(g: Setup, { act = '', id = '', value, delta }: Send, you: string): Choice | null {
  if (g.phase !== 'setup') return null
  const has = (now: Setup) => placesOf(now).some((p) => p?.id === id)
  const canPick = (now: Setup) => !has(now) && placesOf(now).includes(null) && !(now.setup && 'played' in now.setup && now.setup.played?.includes(id))
  const read = settings[act]
  if (read) {
    const before = read(g)
    if (String(before) === value) return null
    const undo: Send[] = [{ act, id: String(before), value: String(before) }]
    // Without a free place the last one goes, with the category in it.
    const last = act === 'places' && Number(value) < Number(before) && !g.places!.includes(null) && g.places!.at(-1)
    if (last) undo.push({ act: 'pick', id: last.id })
    return { undo, fits: (now) => String(read(now)) === value && (act !== 'mode' || !!now.modes?.includes(String(before))) }
  }
  switch (act) {
    case 'pick':
      return { undo: [{ act: 'unpick', id }], fits: (now) => placesOf(now).some((p) => p?.id === id && p.by === you) }
    case 'unpick':
      return { undo: [{ act: 'pick', id }], fits: canPick }
    case 'team': {
      const before = listsOf(g).findIndex((list) => list.includes(id))
      // The rules have no way back to "no team yet".
      if (before < 0) return null
      return { undo: [{ act, id, value: String(before) }], fits: (now) => !!listsOf(now)[Number(value)]?.includes(id) && before < listsOf(now).length }
    }
    case 'category': {
      const was = g.chosen!.includes(id)
      return { undo: [{ act, id }], fits: (now) => now.chosen!.includes(id) !== was }
    }
    case 'role': {
      const was = g.deck!.roles.includes(id)
      return { undo: [{ act, id }], fits: (now, online) => now.deck!.roles.includes(id) !== was && (!was || roomFor(now, online, 0)) }
    }
    case 'wolves': {
      const after = g.deck!.wolves + Number(delta)
      return { undo: [{ act, delta: String(-Number(delta)) }], fits: (now, online) => now.deck!.wolves === after && (Number(delta) > 0 || roomFor(now, online, 1)) }
    }
    default:
      return null
  }
}
