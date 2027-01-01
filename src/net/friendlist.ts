import { CODE_ALPHABET, CODE_LENGTH, isLook, MAX_PLAYERS, NAME_MAX, TAG_LENGTH } from './protocol.ts'
import type { Look } from './protocol.ts'

const PING_MS = 5_000
const SILENCE_MS = 15_000
/** How long a new connection may take to prove who it is. */
const PROOF_MS = 10_000
/** How long a last message gets before the connection closes. */
const GOODBYE_MS = 1_000
const RATE = { ms: 10_000, messages: 40 }
const MAX_CHARS = 2_000
const MAX = { friends: 100, requests: 50, strangers: 20 }

const KEY = /^[\w-]{43}\.[\w-]{43}$/

/** The player tag comes from the public key, so it cannot be used without the private one. */
export async function tagOf(key: string) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))
  // Five bits, skipping the one value past the alphabet.
  return [...hash].map((n) => CODE_ALPHABET[n & 31] ?? '').join('').slice(0, TAG_LENGTH)
}

const CURVE = { name: 'ECDSA', namedCurve: 'P-256' }
const SIGN = { name: 'ECDSA', hash: 'SHA-256' }
const toText = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)))

export interface Identity {
  tag: string
  /** The public key. */
  key: string
  sign(text: string): Promise<string>
}

/** A new secret for `readIdentity`. It stays on this PC. */
export async function makeSecret() {
  const { d, x, y } = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey(CURVE, true, ['sign', 'verify'])).privateKey)
  return JSON.stringify({ d, x, y })
}

export async function readIdentity(secret: string): Promise<Identity> {
  const { d, x, y } = JSON.parse(secret) as JsonWebKey
  const own = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d, x, y }, CURVE, false, ['sign'])
  const key = `${x}.${y}`
  return { key, tag: await tagOf(key), sign: async (text) => toText(await crypto.subtle.sign(SIGN, own, new TextEncoder().encode(text))) }
}

async function isSigned(key: string, sig: string, text: string) {
  const [x, y] = key.split('.')
  const theirs = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y }, CURVE, false, ['verify'])
  return crypto.subtle.verify(SIGN, theirs, Uint8Array.from(atob(sig), (c) => c.charCodeAt(0)), new TextEncoder().encode(text))
}

export interface Person extends Look {
  name: string
}

/** What friends may know about this player. */
export interface Status {
  state: 'online' | 'lobby' | 'game'
  count?: number
  /** The id of the running game. */
  game?: string
  /** Only when friends may join. */
  code?: string
}

type Message =
  | { t: 'hi'; key: string; nonce: string; run: string }
  | { t: 'proof'; sig: string }
  | { t: 'ping' }
  /** Nothing between us, any more or yet. */
  | { t: 'none' }
  /** No to a request. */
  | { t: 'no' }
  | ({ t: 'wants' } & Person)
  | ({ t: 'friend' } & Person & Status)
  | { t: 'invite'; code: string }
  /** No to an invitation. */
  | { t: 'later' }

const short = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max
const isCode = (v: unknown): v is string => short(v, CODE_LENGTH) && v.length === CODE_LENGTH && [...v].every((c) => CODE_ALPHABET.includes(c))

function personOf(m: Record<string, unknown>): Person | null {
  if (!short(m.name, NAME_MAX * 2)) return null
  const name = m.name.replace(/\s+/g, ' ').trim()
  const { color, figure, mood, extra } = m
  if (!name || name.length > NAME_MAX || !isLook('color', color) || !isLook('figure', figure) || !isLook('mood', mood) || !isLook('extra', extra)) return null
  return { name, color, figure, mood, extra }
}

/** Everything from another PC is untrusted: returns null unless the message is well formed. */
export function parseFriend(raw: unknown): Message | null {
  if (typeof raw !== 'object' || raw === null || JSON.stringify(raw).length > MAX_CHARS) return null
  const m = raw as Record<string, unknown>
  switch (m.t) {
    case 'hi':
      return short(m.key, 87) && KEY.test(m.key) && short(m.nonce, 64) && m.nonce.length >= 32 && short(m.run, 64) ? { t: 'hi', key: m.key, nonce: m.nonce, run: m.run } : null
    case 'proof':
      return short(m.sig, 100) ? { t: 'proof', sig: m.sig } : null
    case 'ping':
    case 'none':
    case 'no':
    case 'later':
      return { t: m.t }
    case 'wants': {
      const person = personOf(m)
      return person && { t: 'wants', ...person }
    }
    case 'friend': {
      const person = personOf(m)
      if (!person || (m.state !== 'online' && m.state !== 'lobby' && m.state !== 'game')) return null
      const { count, game, code } = m
      if (count !== undefined && !(Number.isInteger(count) && (count as number) > 0 && (count as number) <= MAX_PLAYERS)) return null
      if ((game !== undefined && !short(game, 32)) || (code !== undefined && !isCode(code))) return null
      return { t: 'friend', ...person, state: m.state, count: count as number | undefined, game, code }
    }
    case 'invite':
      return isCode(m.code) ? { t: 'invite', code: m.code } : null
    default:
      return null
  }
}

interface Known extends Person {
  tag: string
  key: string
  /** When this PC last knew them to be online. */
  seen: number
}

interface Saved {
  friends: Known[]
  requests: Known[]
  /** The tags this player asked. */
  waiting: string[]
  /** Requests that got a no while the other one was offline. */
  declined: string[]
}

/** One connection to another PC. */
export interface Link {
  /** This PC called. */
  ours: boolean
  send(m: unknown): void
  close(): void
  /** What identifies the encryption at both ends, own end first. Signed, so nobody can sit in between and pass messages on. */
  ends(): [string, string]
}

interface Contact {
  link: Link
  nonce: string
  since: number
  heard: number
  pinged: number
  /** The messages in the current stretch of time. */
  window: { since: number; count: number }
  /** Closes then. */
  closing: number | null
  hi: { key: string; nonce: string; run: string; tag: string } | null
  proven: boolean
  /** The last thing this PC said about the two of them. */
  told: string
  status: Status | null
}

export const clock = () => performance.now()

/**
 * Who is a friend, who wants to be one, and what everyone is doing. Knows nothing about the network.
 * Both sides say where they stand whenever they connect, so a yes, a no or a removal also arrives days later.
 */
export class FriendList {
  readonly me: Identity
  private saved: Saved
  private save: (text: string) => void
  private changed: () => void
  private run = crypto.randomUUID()
  private contacts = new Set<Contact>()
  private live = new Map<string, Contact>()
  private self: Person & Status = { name: 'Spieler', color: 0, figure: 0, mood: 0, extra: 0, state: 'online' }
  /** Friends the host removed from this lobby get no code. */
  private banned = new Set<string>()
  /** The friends who invite this player, with the code. The newest is last. */
  readonly invites = new Map<string, string>()
  /** Whom this player invited. */
  readonly invited = new Set<string>()

  constructor(me: Identity, text: string | undefined, save: (text: string) => void, changed: () => void) {
    this.me = me
    this.saved = { friends: [], requests: [], waiting: [], declined: [], ...JSON.parse(text ?? '{}') }
    this.save = save
    this.changed = changed
  }

  get friends(): readonly Known[] { return this.saved.friends }
  get requests(): readonly Known[] { return this.saved.requests }
  get waiting(): readonly string[] { return this.saved.waiting }
  /** What a friend is doing, or null while they are offline. */
  statusOf = (tag: string) => this.live.get(tag)?.status ?? null
  isLinked = (tag: string) => this.live.has(tag)
  /** Everyone this PC should be connected to. */
  targets = () => [...this.saved.friends.map((f) => f.tag), ...this.saved.waiting].filter((t) => !this.live.has(t))

  /** Asks someone to be friends. Returns what is wrong with the tag, or null. */
  add(text: string): string | null {
    const tag = text.toUpperCase().replace(/[#\s-]/g, '')
    if (![...tag].every((c) => CODE_ALPHABET.includes(c))) return 'Ein Tag hat nur Buchstaben und Ziffern, aber kein 0, 1, I, L und O.'
    if (tag.length !== TAG_LENGTH) return `Dieser Tag ist nicht vollständig. Er hat ${TAG_LENGTH} Zeichen.`
    if (tag === this.me.tag) return 'Das ist dein eigener Tag.'
    if (this.isFriend(tag)) return 'Ihr seid schon Freunde.'
    if (this.saved.waiting.includes(tag)) return 'Diese Person hast du schon gefragt.'
    if (this.saved.friends.length + this.saved.waiting.length >= MAX.friends) return `Mehr als ${MAX.friends} Freunde gehen nicht.`
    if (this.saved.requests.some((r) => r.tag === tag)) this.accept(tag)
    else {
      this.saved.waiting.push(tag)
      this.update(tag)
    }
    return null
  }

  accept(tag: string) {
    const person = this.saved.requests.find((r) => r.tag === tag)
    if (person) this.befriend(person)
  }

  decline(tag: string) {
    this.drop('requests', tag)
    const contact = this.live.get(tag)
    if (contact) this.say(contact, { t: 'no' })
    else this.saved.declined.push(tag)
    this.update(tag)
  }

  /** Ends a friendship, or takes back a request. */
  remove(tag: string) {
    this.drop('friends', tag)
    this.saved.waiting = this.saved.waiting.filter((t) => t !== tag)
    this.update(tag)
  }

  invite(tag: string, code: string) {
    const contact = this.live.get(tag)
    if (!contact || !this.isFriend(tag)) return
    contact.link.send({ t: 'invite', code })
    this.invited.add(tag)
    this.changed()
  }

  /** Forgets an invitation. `no` tells the one who sent it. */
  answerInvite(tag: string, no: boolean) {
    if (this.invites.delete(tag) && no) this.live.get(tag)?.link.send({ t: 'later' })
    this.changed()
  }

  /** Someone the host sends away. It counts until the lobby ends. */
  ban(tag: string) {
    this.banned.add(tag)
    this.tell(tag)
  }

  setSelf(self: Person & Status) {
    if (self.state === 'online') {
      this.banned.clear()
      this.invited.clear()
    }
    this.self = self
    for (const tag of this.live.keys()) if (this.isFriend(tag)) this.tell(tag)
  }

  /** Cuts every connection, for example to appear offline. */
  disconnect() {
    for (const contact of [...this.contacts]) this.cut(contact)
  }

  /** Takes over a fresh connection. What comes in belongs in `receive`, its end in `closed`. */
  attach(link: Link) {
    const contact: Contact = {
      link, nonce: crypto.randomUUID(), since: clock(), heard: clock(), pinged: clock(), window: { since: clock(), count: 0 },
      closing: null, hi: null, proven: false, told: '', status: null,
    }
    if ([...this.contacts].filter((c) => !c.proven).length >= MAX.strangers) {
      link.close()
      return { receive() {}, closed() {} }
    }
    this.contacts.add(contact)
    link.send({ t: 'hi', key: this.me.key, nonce: contact.nonce, run: this.run })
    // Checking a key takes a moment. The messages must stay in order.
    let queue = Promise.resolve()
    return {
      receive: (raw: unknown) => {
        const t = clock()
        if (t - contact.window.since > RATE.ms) contact.window = { since: t, count: 0 }
        if (++contact.window.count > RATE.messages) return this.cut(contact)
        contact.heard = t
        queue = queue.then(() => this.contacts.has(contact) ? this.handle(contact, parseFriend(raw)) : undefined).catch(() => this.cut(contact))
        return queue
      },
      closed: () => this.cut(contact),
    }
  }

  /** Call about once a second. */
  tick() {
    const t = clock()
    for (const c of [...this.contacts]) {
      if (t - c.heard > SILENCE_MS || (!c.proven && t - c.since > PROOF_MS) || (c.closing !== null && t > c.closing)) this.cut(c)
      else if (t - c.pinged > PING_MS) {
        c.pinged = t
        c.link.send({ t: 'ping' })
      }
    }
    // So a crash of this PC costs no more than a minute of "Zuletzt online".
    const online = this.saved.friends.filter((f) => this.live.has(f.tag))
    if (!online.some((f) => Date.now() - f.seen > 60_000)) return
    for (const f of online) f.seen = Date.now()
    this.write()
  }

  private async handle(c: Contact, m: Message | null) {
    if (!m) return this.cut(c)
    if (m.t === 'hi') {
      if (c.hi) return this.cut(c)
      const tag = await tagOf(m.key)
      const known = this.saved.friends.find((f) => f.tag === tag)
      if (tag === this.me.tag || (known && known.key !== m.key)) return this.cut(c)
      c.hi = { key: m.key, nonce: m.nonce, run: m.run, tag }
      const [own, other] = c.link.ends()
      c.link.send({ t: 'proof', sig: await this.me.sign(claim(m.nonce, this.me.tag, tag, own, other)) })
    } else if (m.t === 'proof') {
      if (!c.hi || c.proven) return this.cut(c)
      const [own, other] = c.link.ends()
      if (!(await isSigned(c.hi.key, m.sig, claim(c.nonce, c.hi.tag, this.me.tag, other, own)))) return this.cut(c)
      if (this.contacts.has(c)) this.prove(c, c.hi)
    } else if (!c.proven || !c.hi) return this.cut(c)
    // A connection that lost against another one between the same two only waits for its end.
    else if (this.live.get(c.hi.tag) === c) this.listen(c, c.hi, m)
  }

  /** Two friends who call each other at the same moment keep the call of the smaller tag. */
  private prove(c: Contact, hi: NonNullable<Contact['hi']>) {
    c.proven = true
    const old = this.live.get(hi.tag)
    const wanted = c.link.ours === this.me.tag < hi.tag
    if (old && old.hi?.run === hi.run && old.link.ours !== c.link.ours && !wanted) {
      // The other side decides the same, maybe a moment later.
      c.closing = clock() + GOODBYE_MS
      return
    }
    if (old) {
      c.status = old.status
      old.closing = clock() + GOODBYE_MS
    }
    this.live.set(hi.tag, c)
    this.touch(hi.tag)
    this.tell(hi.tag)
  }

  private listen(c: Contact, { tag, key }: NonNullable<Contact['hi']>, m: Message) {
    const friend = this.saved.friends.find((f) => f.tag === tag)
    switch (m.t) {
      case 'none':
        this.drop('friends', tag)
        this.drop('requests', tag)
        break
      case 'no':
        this.saved.waiting = this.saved.waiting.filter((t) => t !== tag)
        break
      case 'wants': {
        const person: Known = { tag, key, seen: Date.now(), name: m.name, color: m.color, figure: m.figure, mood: m.mood, extra: m.extra }
        if (friend) break
        if (this.saved.waiting.includes(tag)) return this.befriend(person)
        if (this.saved.declined.includes(tag)) {
          this.saved.declined = this.saved.declined.filter((t) => t !== tag)
          this.say(c, { t: 'no' })
          break
        }
        this.drop('requests', tag)
        if (this.saved.requests.length < MAX.requests) this.saved.requests.push(person)
        break
      }
      case 'friend': {
        const { t: _, state, count, game, code, ...person } = m
        // Said before they knew that it is over.
        if (!friend && !this.saved.waiting.includes(tag)) return
        c.status = { state, count, game, code }
        // An invitation ends with the lobby it is for.
        if (state === 'online') this.invites.delete(tag)
        if (!friend) return this.befriend({ tag, key, seen: Date.now(), ...person })
        Object.assign(friend, person, { seen: Date.now() })
        break
      }
      case 'invite':
        if (!friend) return
        this.invites.delete(tag)
        this.invites.set(tag, m.code)
        break
      case 'later':
        this.invited.delete(tag)
        break
      default: return
    }
    this.update(tag)
  }

  private isFriend = (tag: string) => this.saved.friends.some((f) => f.tag === tag)

  private drop(list: 'friends' | 'requests', tag: string) {
    this.saved[list] = this.saved[list].filter((f) => f.tag !== tag)
  }

  private befriend(person: Known) {
    this.drop('friends', person.tag)
    this.drop('requests', person.tag)
    this.saved.waiting = this.saved.waiting.filter((t) => t !== person.tag)
    this.saved.declined = this.saved.declined.filter((t) => t !== person.tag)
    this.saved.friends.push(person)
    this.update(person.tag)
  }

  private touch(tag: string) {
    const friend = this.saved.friends.find((f) => f.tag === tag)
    if (friend) friend.seen = Date.now()
  }

  private write = () => this.save(JSON.stringify(this.saved))

  private update(tag: string) {
    if (!this.isFriend(tag)) {
      this.invites.delete(tag)
      this.invited.delete(tag)
    }
    this.write()
    this.tell(tag)
    this.changed()
  }

  /** Says where the two stand, unless that is what was said last. */
  private tell(tag: string) {
    const c = this.live.get(tag)
    if (!c) return
    const { state, count, game, code, ...person } = this.self
    const friend = this.isFriend(tag)
    const waiting = this.saved.waiting.includes(tag)
    this.say(c, friend ? { t: 'friend', ...person, state, count, game, code: this.banned.has(tag) ? undefined : code } : waiting ? { t: 'wants', ...person } : { t: 'none' })
    // Strangers get time to say what they want, and no more.
    const related = friend || waiting || this.saved.requests.some((r) => r.tag === tag)
    c.closing = related ? null : clock() + GOODBYE_MS * 3
  }

  private say(c: Contact, m: Message) {
    const text = JSON.stringify(m)
    if (text === c.told) return
    c.told = text
    c.link.send(m)
  }

  private cut(c: Contact) {
    if (!this.contacts.delete(c)) return
    c.link.close()
    const tag = c.hi?.tag
    if (!tag || this.live.get(tag) !== c) return
    this.live.delete(tag)
    this.touch(tag)
    this.invites.delete(tag)
    this.invited.delete(tag)
    this.write()
    this.changed()
  }
}

/** What the one with `tag` signs for the other one. */
const claim = (nonce: string, tag: string, other: string, end: string, otherEnd: string) => ['streamer-games-friends', nonce, tag, other, end, otherEnd].join('\n')
