import type { Look } from '../net/protocol.ts'
import { avatar } from './avatar.ts'
import { html } from './dom.ts'
import type { Html } from './dom.ts'
import { icons } from './icons.ts'
import type { Level } from './sounds.ts'
import { nameTag } from './table.ts'

/** The panels at the right edge. Only one is open at a time, the browser opens and closes them. */
const drawer = (id: string, title: string, content: unknown, foot: unknown = null) => html`<aside class="drawer" id="${id}" popover data-key="${id}" aria-labelledby="${id}-title">
  <header><h2 id="${id}-title">${title}</h2><button class="tool" popovertarget="${id}" popovertargetaction="hide" aria-label="${title} schließen">${icons.cross}</button></header>
  <div class="inside">${content}</div>
  ${foot && html`<footer>${foot}</footer>`}
</aside>`

export const settingsButton = (label: boolean) =>
  html`<button class="quiet" popovertarget="settings" aria-label="Einstellungen" title="Einstellungen">${icons.settings}${label && html`<span>Einstellungen</span>`}</button>`

/** What the settings panel shows. */
export interface Settings {
  levels: Record<Level, number> & { muted: boolean }
  /** The narrator is switched off in Werwölfe. */
  silent: boolean
  fullscreen: boolean
  lessMotion: boolean
  cameras: { id: string; name: string }[]
  camera: string
  /** The preview is running. */
  preview: boolean
  cameraError: string | null
  hidden: boolean
  /** The second click on "Neuer Tag" is next. Null while there is no tag. */
  newTag: boolean | null
  version: string
  report: Html
}

const LEVELS: [Level, string][] = [['all', 'Gesamt'], ['effects', 'Effekte'], ['voice', 'Erzählstimme']]

const toggle = (name: string, label: string, on: boolean, note: string | null = null) => html`<label class="switch">
  <input type="checkbox" role="switch" name="${name}" ${on && html`checked`} ${note && html`aria-describedby="${name}-note"`} />
  <span>${label}${note && html`<small id="${name}-note">${note}</small>`}</span><i></i>
</label>`

export const settingsPanel = (s: Settings) => drawer('settings', 'Einstellungen', html`
  <section aria-labelledby="set-sound"><h3 id="set-sound">Ton</h3>
    ${LEVELS.map(([level, label]) => {
      const off = s.levels.muted || (level === 'voice' && s.silent)
      return html`<label class="level ${off && 'is-off'}"><span>${label}</span><output>${off ? 'Aus' : `${s.levels[level]} %`}</output>
        <input type="range" name="level-${level}" min="0" max="100" step="5" value="${s.levels[level]}" style="--v:${s.levels[level]}%" /></label>`
    })}
    ${toggle('muted', 'Alles stumm', s.levels.muted)}
  </section>
  <section aria-labelledby="set-picture"><h3 id="set-picture">Bild</h3>
    ${toggle('fullscreen', 'Vollbild', s.fullscreen, 'Geht auch mit F11.')}
    ${toggle('less-motion', 'Bewegung reduzieren', s.lessMotion, 'Ausgeschaltet gilt, was in Windows eingestellt ist.')}
  </section>
  <section aria-labelledby="set-camera"><h3 id="set-camera">Kamera</h3>
    <div class="row">
      <select name="camera" aria-label="Kamera">
        <option value="" ${!s.camera && html`selected`}>Standardkamera</option>
        ${s.cameras.map((c) => html`<option value="${c.id}" ${c.id === s.camera && html`selected`}>${c.name}</option>`)}
      </select>
      <button class="secondary" data-do="preview" aria-pressed="${s.preview}">${s.preview ? 'Beenden' : 'Testen'}</button>
    </div>
    ${s.preview && html`<video id="preview" class="mirror" autoplay muted playsinline aria-label="Dein Kamerabild"></video>`}
    ${s.cameraError && html`<p class="error" role="alert">${s.cameraError}</p>`}
  </section>
  <section aria-labelledby="set-friends"><h3 id="set-friends">Freunde</h3>
    ${toggle('hidden', 'Offline erscheinen', s.hidden, 'Freunde sehen dich nicht und können dich nicht einladen.')}
    ${s.newTag !== null && html`<div class="renew"><p>Neuer Spieler-Tag<small>Deine Freunde musst du danach neu hinzufügen.</small></p><button class="${s.newTag ? 'tool no' : 'secondary'}" data-do="new-tag">${s.newTag ? 'Wirklich?' : 'Neuer Tag'}</button></div>`}
  </section>`, html`<small>Version ${s.version}</small>${s.report}`)

export interface Friend extends Look {
  tag: string
  name: string
  /** `open`: in a lobby this player may join. `here`: in the same one. */
  state: 'open' | 'here' | 'lobby' | 'game' | 'online' | 'offline'
  /** How many people are in the lobby. */
  count?: number
  /** The title of the running game. */
  game?: string
  /** When this PC last knew them to be online. */
  seen: number
  /** Got an invitation from this PC. */
  invited?: boolean
}

export interface Friends {
  /** The own tag, like "K7QM4XRD". */
  tag: string
  tagShown: boolean
  tagCopied: boolean
  list: Friend[]
  /** People who want to be friends. */
  requests: Friend[]
  /** Tags that have not answered yet. */
  waiting: string[]
  /** The tags of friends who invite this player. */
  invites: string[]
  /** This player is in a lobby and can invite. */
  canInvite: boolean
  editing: boolean
  /** The friend who is about to be removed. */
  removing: string | null
  error: string | null
  /** Another window of this PC has the list. */
  elsewhere: boolean
  /** This player appears offline. */
  hidden: boolean
  /** Whether friends may join the own lobby, or null without one. */
  open: boolean | null
  /** The friend whose lobby this player wants to join, and what that costs. */
  joining: { tag: string; text: string } | null
}

export const showTag = (tag: string) => `#${tag.slice(0, 4)}-${tag.slice(4)}`

const day = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)

/** "heute, 21:40", "gestern, 21:40" or "am 24.12.2026, 21:40". */
export function lastSeen(ms: number, now = Date.now()) {
  const time = new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  // Rounded, because a day with a change to summer time has 23 hours.
  const days = Math.round((day(now) - day(ms)) / 86_400_000)
  const date = days <= 0 ? 'heute' : days === 1 ? 'gestern' : `am ${new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
  return `${date}, ${time}`
}

const stateText = (f: Friend) =>
  ({ open: `Lobby, ${f.count} von 10`, here: 'In deiner Lobby', lobby: 'In einer Lobby', game: `Im Spiel: ${f.game}`, online: 'Online', offline: `Zuletzt online: ${lastSeen(f.seen)}` })[f.state]

const person = (f: Friend, text: string, buttons: unknown) => html`<li class="c${f.color} is-${f.state}" data-key="${f.tag}">
  <i class="portrait">${avatar(f)}</i>
  <div>${nameTag(f.name)}<small>${text}</small></div>
  <div class="does">${buttons}</div>
</li>`

const answer = (what: 'invite' | 'request', f: Friend, yes: string) => html`
  <button class="tool yes" data-do="${what === 'invite' ? 'join-friend' : 'request-yes'}" data-id="${f.tag}">${yes}</button>
  <button class="tool" data-do="${what}-no" data-id="${f.tag}" aria-label="${f.name} ablehnen" title="Ablehnen">${icons.cross}</button>`

/** Joining a friend ends the stay in this lobby. */
const change = (f: Friend) => html`
  <button class="tool no" data-do="join-friend" data-id="${f.tag}">Wechseln</button>
  <button class="tool" data-do="join-not" aria-label="Hier bleiben" title="Hier bleiben">${icons.cross}</button>`

const group = (title: string, rows: unknown[]) => rows.length > 0 && html`<section data-key="${title}"><h3>${title} <small>${rows.length}</small></h3><ul>${rows}</ul></section>`

export const isOnline = (f: Friend) => f.state !== 'offline'
const news = (v: Friends) => v.requests.length + v.invites.length

/** Opens the friends list: the tab at the edge of the window, or a small button in the header of a game. */
export function friendsButton(v: Friends, edge: boolean) {
  const online = v.list.filter(isOnline).length
  const label = `Freunde, ${online} online${news(v) ? `, ${news(v)} neu` : ''}`
  return html`<button class="${edge ? 'edge' : 'quiet'}" popovertarget="friends" aria-label="${label}" title="Freunde" ${edge && html`data-key="edge"`}>${icons.friends}${edge && html`<span>${online}</span>`}${news(v) > 0 && html`<b class="news">${news(v)}</b>`}</button>`
}

export function friendsPanel(v: Friends) {
  const row = (f: Friend) => v.joining?.tag === f.tag ? person(f, v.joining.text, change(f)) : person(f, stateText(f),
    v.editing
      ? html`<button class="tool ${v.removing === f.tag && 'no'}" data-do="unfriend" data-id="${f.tag}" aria-label="${f.name} ${v.removing === f.tag ? 'wirklich entfernen?' : 'entfernen'}">${v.removing === f.tag ? 'Wirklich?' : 'Entfernen'}</button>`
      : v.invites.includes(f.tag)
        ? answer('invite', f, 'Beitreten')
        : f.state === 'open'
          ? html`<button class="tool yes" data-do="join-friend" data-id="${f.tag}">Beitreten</button>`
          : v.canInvite && isOnline(f) && f.state !== 'here' && html`<button class="tool" data-do="invite" data-id="${f.tag}" ${f.invited && html`disabled`}>${f.invited ? 'Eingeladen' : 'Einladen'}</button>`)
  const of = (...states: Friend['state'][]) => v.list.filter((f) => states.includes(f.state) && !v.invites.includes(f.tag))
  if (v.elsewhere) return drawer('friends', 'Freunde', html`<div class="nobody"><h3>In einem anderen Fenster offen</h3><p>Streamer Games läuft auf diesem PC zweimal. Deine Freunde findest du im ersten Fenster.</p></div>`)
  const nobody = !v.list.length && !v.requests.length && !v.waiting.length
  return drawer('friends', 'Freunde', html`
    ${v.hidden && html`<p class="hint">Du erscheinst offline. Das änderst du in den Einstellungen.</p>`}
    ${v.open !== null && html`<div class="open-lobby">${toggle('open', 'Lobby offen für Freunde', v.open, v.hidden ? null : v.open ? 'Freunde können ohne Code beitreten.' : 'Nur mit Code oder Einladung.')}</div>`}
    ${nobody && html`<div class="nobody"><div class="trio" aria-hidden="true">${[[5, 1, 1, 1], [2, 2, 1, 7], [1, 0, 0, 0]].map(([color, figure, mood, extra]) => html`<i class="c${color}">${avatar({ figure: figure!, mood: mood!, extra: extra! })}</i>`)}</div>
      <h3>Noch keine Freunde</h3><p>Füge jemanden in einer gemeinsamen Lobby hinzu, oder gib unten den Spieler-Tag ein. Danach kommt ihr ohne Code zusammen.</p></div>`}
    ${group('Einladungen', v.list.filter((f) => v.invites.includes(f.tag)).map(row))}
    ${group('Anfragen', v.requests.map((f) => person(f, showTag(f.tag), answer('request', f, 'Annehmen'))))}
    ${group('Offene Lobby', of('open').map(row))}
    ${group('Online', of('online', 'here', 'lobby', 'game').map(row))}
    ${group('Offline', of('offline').toSorted((a, b) => b.seen - a.seen).map(row))}
    ${group('Ausstehend', v.waiting.map((tag) => html`<li class="is-waiting" data-key="${tag}"><div><strong>${showTag(tag)}</strong><small>Hat noch nicht geantwortet</small></div><div class="does"><button class="tool" data-do="request-cancel" data-id="${tag}">Zurückziehen</button></div></li>`))}
    ${v.list.length > 0 && html`<button class="quiet edit" data-do="edit-friends" aria-pressed="${v.editing}">${v.editing ? icons.check : icons.adjust}<span>${v.editing ? 'Fertig' : 'Freunde entfernen'}</span></button>`}`, html`
    <form data-form="friend">
      <label for="friend-tag">Spieler-Tag hinzufügen</label>
      <div class="row"><input id="friend-tag" name="friend-tag" class="code" maxlength="12" placeholder="#ABCD-2345" autocomplete="off" spellcheck="false" ${v.error && html`aria-invalid="true" aria-describedby="friend-error"`} /><button class="secondary">Anfragen</button></div>
      ${v.error && html`<p class="error" id="friend-error" role="alert">${v.error}</p>`}
    </form>
    ${v.tag && html`<div class="mytag"><span>Dein Tag</span><output>${v.tagShown ? showTag(v.tag) : '#••••-••••'}</output>
      <button class="quiet" data-do="show-tag" aria-pressed="${v.tagShown}">${v.tagShown ? 'Verbergen' : 'Anzeigen'}</button>
      <button class="quiet" data-do="copy-tag">${v.tagCopied ? icons.check : icons.copy}<span>${v.tagCopied ? 'Kopiert' : 'Kopieren'}</span></button></div>`}`)
}

/** The newest invitation. Never shown in a running game. */
export const inviteNotice = (f: Friend, joining: Friends['joining']) => html`<div class="invite c${f.color}" role="status" data-key="invite-${f.tag}">
  <i class="portrait">${avatar(f)}</i>
  <p><strong>${f.name}</strong> lädt dich ein<small>${joining?.tag === f.tag ? joining.text : stateText(f)}</small></p>
  <div class="does">${joining?.tag === f.tag ? change(f) : answer('invite', f, 'Beitreten')}</div>
</div>`
