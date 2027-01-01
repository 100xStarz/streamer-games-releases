// Bump when host and client builds stop understanding each other.
export const PROTOCOL = 13
export const MIN_PLAYERS = 3
export const MAX_PLAYERS = 10
/** How many choices each part of an avatar has. */
export const LOOK = { color: 10, figure: 8, mood: 6, extra: 9 }
export const NAME_MAX = 16

// No 0/O, 1/I/L: codes get read out loud over the voice call.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6
export const TAG_LENGTH = 8

export const isTag = (t: unknown): t is string => typeof t === 'string' && t.length === TAG_LENGTH && [...t].every((c) => CODE_ALPHABET.includes(c))

export const makeCode = () => {
  let code = ''
  while (code.length < CODE_LENGTH) {
    // Six bits, rejecting values past the alphabet, keeps every character equally likely.
    const n = crypto.getRandomValues(new Uint8Array(1))[0]! & 63
    code += CODE_ALPHABET[n] ?? ''
  }
  return code
}

export const cleanCode = (text: string) =>
  [...text.toUpperCase()].filter((c) => CODE_ALPHABET.includes(c)).join('').slice(0, CODE_LENGTH)

/** An avatar, sent as one small number per part. */
export type Look = { [part in keyof typeof LOOK]: number }

export const isLook = (part: keyof Look, n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < LOOK[part]

export interface Profile extends Look {
  name: string
  /** Secret per PC. Proves a returning player owns the seat, so it is never sent to other players. */
  token: string
  /** How others can add this player as a friend. Missing in 2.0.0, and while the player appears offline. */
  tag?: string
}

export type Intent =
  | { t: 'cam'; on: boolean }
  | { t: 'director'; id: string }
  | { t: 'kick'; id: string }
  | { t: 'game'; id: string }
  | { t: 'start' }
  | { t: 'stop' }
  | { t: 'reset' }
  /** Checked by the running game, which knows its own actions. */
  | { t: 'act'; action: unknown }
  | { t: 'leave' }

export type ToHost = ({ t: 'hello'; v: number } & Profile) | Intent

export interface PlayerView extends Look {
  id: string
  name: string
  peerId: string
  cam: boolean
  connected: boolean
  tag?: string
}

export interface LobbyView {
  code: string
  players: PlayerView[]
  hostId: string
  directorId: string | null
  gameId: string | null
  /** What this player may see of the running game, or null in the lobby. */
  game: unknown
  /** The director is gone: nothing moves until they return or the host appoints someone else. */
  paused: boolean
  /** Questions from earlier evenings that the host can make available again. */
  resettable: number
}

export type ToClient =
  | { t: 'state'; you: string; view: LobbyView }
  /** A part of a picture that only the host has, before the state that shows it. `at` is where it belongs. */
  | { t: 'picture'; name: string; at: number; data: string }
  | { t: 'reject'; reason: string }
  | { t: 'ended' }

/** Everything from the network is untrusted: returns null unless the message is well formed. */
export function parseToHost(raw: unknown): ToHost | null {
  if (typeof raw !== 'object' || raw === null) return null
  const m = raw as Record<string, unknown>
  switch (m.t) {
    case 'hello': {
      if (typeof m.v !== 'number' || typeof m.name !== 'string' || typeof m.token !== 'string') return null
      const name = m.name.replace(/\s+/g, ' ').trim()
      if (!name || name.length > NAME_MAX || m.token.length < 16 || m.token.length > 64) return null
      const { color, figure, mood, extra } = m
      if (!isLook('color', color) || !isLook('figure', figure) || !isLook('mood', mood) || !isLook('extra', extra)) return null
      return { t: 'hello', v: m.v, name, color, figure, mood, extra, token: m.token, ...(isTag(m.tag) && { tag: m.tag }) }
    }
    case 'cam':
      return typeof m.on === 'boolean' ? { t: 'cam', on: m.on } : null
    case 'director':
      return typeof m.id === 'string' ? { t: 'director', id: m.id } : null
    case 'kick':
      return typeof m.id === 'string' ? { t: 'kick', id: m.id } : null
    case 'game':
      return typeof m.id === 'string' ? { t: 'game', id: m.id } : null
    case 'act':
      return { t: 'act', action: m.action }
    case 'start':
    case 'stop':
    case 'reset':
    case 'leave':
      return { t: m.t }
    default:
      return null
  }
}
