import { NAME_MAX, CODE_LENGTH } from '../net/protocol.ts'
import type { Look, Profile } from '../net/protocol.ts'
import type { Update } from '../update.ts'
import { avatar, EXTRA_NAMES, FIGURE_NAMES, MOOD_NAMES } from './avatar.ts'
import { html } from './dom.ts'
import type { Html } from './dom.ts'
import { icons, logo } from './icons.ts'
import { settingsButton } from './panels.ts'

const COLOR_NAMES = ['Ziegelrot', 'Himmelblau', 'Senfgelb', 'Pflaume', 'Petrol', 'Rosa', 'Moosgrün', 'Nachtblau', 'Zimt', 'Schiefer']

/** What the start page shows. */
export interface Home {
  profile: Profile
  code: string
  busy: boolean
  /** The field with an error. */
  wrong: string | null
  errorText(at: string): unknown
  update: Update
  report: Html
}

/** One row of the avatar builder. Every choice shows the avatar as it would look with it. */
const choices = (profile: Profile, part: keyof Look, title: string, names: string[]) => html`<fieldset class="parts">
  <legend>${title}</legend>
  <div>
    ${names.map(
      (name, i) => html`<label class="part c${part === 'color' ? i : profile.color} ${part === 'color' && 'swatch'}" title="${name}">
        <input type="radio" name="${part}" value="${i}" aria-label="${name}" ${i === profile[part] && html`checked`} />
        ${part !== 'color' && avatar({ ...profile, extra: 0, [part]: i })}
      </label>`,
    )}
  </div>
</fieldset>`

const updateButton = (update: Update) =>
  update.version && html`${update.failed && html`<p class="error" role="alert">Das Update hat nicht geklappt. Versuch es noch einmal.</p>`}
    <button class="secondary yes update" data-do="update" ${update.percent !== null && html`disabled`}>${icons.restart}<span>${
      update.percent === null ? `Update auf ${update.version}` : update.percent < 100 ? `Update lädt … ${update.percent} %` : 'Startet gleich neu …'
    }</span></button>`

/** Opens once after the start. Later the button on the start page is enough. */
const updatePopup = (update: Update) =>
  update.version && html`<div class="popup" id="update" popover role="dialog" aria-labelledby="update-title" tabindex="-1" autofocus>
    <h2 id="update-title">Update verfügbar</h2>
    <p>Streamer Games ${update.version} ist da. Zusammen spielen könnt ihr nur mit derselben Version.</p>
    ${updateButton(update)}
    <button class="quiet" popovertarget="update" popovertargetaction="hide">Später</button>
  </div>`

export function homeScreen({ profile, code, busy, wrong, errorText, update, report }: Home) {
  const locked = busy || update.percent !== null
  return html`<main class="home" data-key="home">
    <h1>${logo}<span>Streamer Games</span></h1>
    <div class="corner">${settingsButton(true)}</div>
    <section class="hero c${profile.color}" aria-label="Du">
      ${avatar(profile)}
      <div class="stand">
        <label for="name">Dein Name</label>
        <input id="name" name="name" form="create" value="${profile.name}" maxlength="${NAME_MAX}" autocomplete="off" spellcheck="false" ${wrong === 'name' && html`aria-invalid="true" aria-describedby="error-name"`} />
        ${errorText('name')}
      </div>
    </section>
    <section class="card options" aria-label="Dein Avatar">
      ${choices(profile, 'figure', 'Figur', FIGURE_NAMES)}
      ${choices(profile, 'mood', 'Ausdruck', MOOD_NAMES)}
      ${choices(profile, 'extra', 'Zubehör', EXTRA_NAMES)}
      ${choices(profile, 'color', 'Farbe', COLOR_NAMES)}
    </section>
    <section class="card entry" aria-label="Spielen">
      <form id="create" data-form="create">
        <button class="primary" ${locked && html`disabled`}>Lobby eröffnen</button>
      </form>
      <form data-form="join">
        <label for="code">Oder Code vom Host eingeben</label>
        <div class="row">
          <input id="code" name="code" class="code" value="${code}" maxlength="${CODE_LENGTH}" autocomplete="off" spellcheck="false" ${wrong === 'code' && html`aria-invalid="true" aria-describedby="error-code"`} />
          <button class="secondary" ${locked && html`disabled`}>Beitreten</button>
        </div>
        ${errorText('code')}
      </form>
      <div class="status" role="status">
        ${errorText('home')}
        ${busy ? html`<span>Verbinde …</span><button class="quiet" data-do="cancel">Abbrechen</button>` : updateButton(update)}
      </div>
      ${report}
    </section>
    ${!busy && updatePopup(update)}
  </main>`
}
