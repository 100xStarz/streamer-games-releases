import type { Running, Seats, UsedQuestions } from '../games/game.ts'
import { games } from '../games/registry.ts'
import { partsOf } from './pictures.ts'
import { MAX_PLAYERS, MIN_PLAYERS, PROTOCOL, parseToHost } from './protocol.ts'
import type { Intent, LobbyView, Profile, ToClient } from './protocol.ts'

/** One link to a player's app. The host's own window uses a local one, so it only ever sees its own view. */
export interface Conn {
  peerId: string
  send(message: ToClient): void
  close(): void
}

/** Remembers asked questions between evenings. */
export interface Storage {
  load(): string[]
  save(ids: string[]): void
}

interface Seat extends Profile {
  id: string
  cam: boolean
  peerId: string
  conn: Conn | null
  /** The names of the pictures this connection has now. */
  sent: Set<string>
}

/** The only authoritative state. The first player to say hello is the host. */
export class Host {
  private code: string
  private seats: Seat[] = []
  private hostId = ''
  private directorId: string | null = null
  private gameId: string | null = null
  private game: Running | null = null
  private storage: Storage
  private used: Set<string>
  /** Never asked twice in one lobby session, not even after a reset. */
  private usedHere = new Set<string>()
  private asked: UsedQuestions = {
    has: (id) => this.used.has(id),
    order: () => [...this.used],
    add: (id) => {
      // Asked again, it goes to the end of the line.
      this.used.delete(id)
      this.used.add(id)
      this.usedHere.add(id)
      this.storage.save([...this.used])
    },
  }

  constructor(code: string, storage: Storage) {
    this.code = code
    this.storage = storage
    this.used = new Set(storage.load())
  }

  receive(conn: Conn, raw: unknown) {
    const message = parseToHost(raw)
    if (!message) return
    const seat = this.seats.find((s) => s.conn === conn)
    if (message.t === 'hello') {
      if (!seat) this.join(conn, message.v, message)
    } else if (seat) {
      const changed = this.apply(seat, message)
      if (changed) this.broadcast(changed === 'director')
    }
  }

  drop(conn: Conn) {
    const seat = this.seats.find((s) => s.conn === conn)
    if (!seat) return
    this.release(seat)
    this.broadcast()
  }

  end() {
    this.game?.stop?.()
    for (const { conn } of this.seats) {
      conn?.send({ t: 'ended' })
      conn?.close()
    }
    this.seats = []
  }

  private join(conn: Conn, version: number, { name, color, figure, mood, extra, token, tag }: Profile) {
    const reject = (reason: string) => {
      conn.send({ t: 'reject', reason })
      conn.close()
    }
    if (version !== PROTOCOL) return reject('Eure Versionen passen nicht zusammen. Holt euch alle die neueste Version.')

    const same = this.seats.find((s) => s.name.toLowerCase() === name.toLowerCase())
    if (same) {
      if (same.token !== token || same.id === this.hostId) {
        return reject('Dieser Name ist in der Lobby schon vergeben.')
      }
      const old = same.conn
      Object.assign(same, { name, color, figure, mood, extra, tag, conn, peerId: conn.peerId, cam: false, sent: new Set() })
      old?.send({ t: 'reject', reason: 'Du bist in einem anderen Fenster wieder beigetreten.' })
      old?.close()
      return this.broadcast()
    }

    if (this.seats.length >= MAX_PLAYERS) {
      const ghost = this.game ? undefined : this.seats.find((s) => !s.conn)
      if (!ghost) return reject('Die Lobby ist voll (10 Personen).')
      this.remove(ghost)
    }
    const id = crypto.randomUUID().slice(0, 8)
    this.hostId ||= id
    this.seats.push({ id, name, color, figure, mood, extra, token, tag, conn, peerId: conn.peerId, cam: false, sent: new Set() })
    this.broadcast()
  }

  /** Returns whether the state changed. */
  private apply(seat: Seat, intent: Intent): boolean | 'director' {
    const isHost = seat.id === this.hostId
    switch (intent.t) {
      case 'cam':
        seat.cam = intent.on
        return true
      case 'director':
        if (!isHost || !this.seats.some((s) => s.id === intent.id && s.conn)) return false
        if (this.game && !this.isPaused()) return false
        this.directorId = intent.id
        return true
      case 'kick': {
        const target = this.seats.find((s) => s.id === intent.id)
        if (!isHost || !target || target === seat) return false
        // Off the table first: closing the link must not count as a drop.
        this.remove(target)
        target.conn?.send({ t: 'reject', reason: 'Der Host hat dich aus der Lobby entfernt.' })
        target.conn?.close()
        return true
      }
      case 'game':
        if (!isHost || this.game || !games.some((g) => g.id === intent.id)) return false
        this.gameId = intent.id
        return true
      case 'start':
        return isHost && this.start()
      case 'stop':
        if (!this.game || !(isHost || seat.id === this.directorId)) return false
        this.game.stop?.()
        this.game = null
        return true
      case 'reset':
        if (!isHost || this.game) return false
        this.used = new Set(this.usedHere)
        this.storage.save([...this.used])
        return true
      case 'act':
        return !!this.game && !this.isPaused() && this.game.act(seat.id, intent.action, this.table())
      case 'leave':
        // The host leaves by ending the lobby.
        if (isHost) return false
        // During a game the seat stays, so a wrong click does not cost any points.
        if (this.game) {
          this.release(seat)
          return true
        }
        this.remove(seat)
        return true
    }
  }

  private start() {
    const game = this.chosen()
    if (this.game || !game || this.isPaused()) return false
    if (this.seats.filter((s) => s.conn).length < (game.min ?? MIN_PLAYERS)) return false
    this.game = game.start(this.asked, { ...this.table(), ids: this.table().online }, () => this.broadcast())
    return true
  }

  private chosen = () => games.find((g) => g.id === this.gameId)
  private isPaused = () => !this.chosen()?.undirected && !this.seats.some((s) => s.id === this.directorId && s.conn)
  private table = (): Seats => ({
    directorId: this.directorId, hostId: this.hostId, ids: this.seats.map((s) => s.id), online: this.seats.filter((s) => s.conn).map((s) => s.id),
  })

  private release(seat: Seat) {
    seat.conn = null
    seat.cam = false
    if (this.isPaused()) this.game?.pause?.()
  }

  private remove(seat: Seat) {
    this.seats = this.seats.filter((s) => s !== seat)
    if (this.directorId === seat.id) this.directorId = null
    if (this.isPaused()) this.game?.pause?.()
  }

  private broadcast(onlyDirector = false) {
    const shared: Omit<LobbyView, 'game'> = {
      code: this.code,
      players: this.seats.map(({ id, name, color, figure, mood, extra, peerId, cam, conn, tag }) => ({
        id, name, color, figure, mood, extra, peerId, cam, connected: conn !== null, ...(tag && { tag }),
      })),
      hostId: this.hostId,
      directorId: this.directorId,
      gameId: this.gameId,
      paused: this.game !== null && this.isPaused(),
      resettable: this.used.size - this.usedHere.size,
    }
    for (const seat of this.seats) {
      const { id, conn, sent } = seat
      if (!conn || (onlyDirector && id !== this.directorId)) continue
      // First the view: it can end a round, and that brings another picture.
      const game = this.game?.view(id, this.table()) ?? null
      const pictures = this.game?.pictures?.(id, this.table()) ?? []
      for (const picture of pictures) if (!sent.has(picture.name)) for (const part of partsOf(picture)) conn.send(part)
      // The player's app keeps no more than these either.
      seat.sent = new Set(pictures.map((p) => p.name))
      conn.send({ t: 'state', you: id, view: { ...shared, game } })
    }
  }
}
