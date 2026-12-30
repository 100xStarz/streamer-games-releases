import { html } from './dom.ts'

const icon = (body: ReturnType<typeof html>) =>
  html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`

export const icons = {
  copy: icon(html`<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>`),
  check: icon(html`<path d="m5 13 4 4L19 7"/>`),
  cam: icon(html`<rect x="3" y="6" width="12" height="12" rx="3"/><path d="m15 11 6-3.5v9L15 13"/>`),
  camOff: icon(html`<path d="M9 6h3a3 3 0 0 1 3 3v2l6-3.5v9L18.500 15"/><path d="M15 15a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a3 3 0 0 1 2-2.800"/><path d="m3 3 18 18"/>`),
  people: icon(html`<circle cx="9" cy="8" r="3.500"/><path d="M3 20c0-4 2.500-6 6-6s6 2 6 6"/><path d="M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3 2.700 3 5.500"/>`),
  leave: icon(html`<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M14 8l4 4-4 4"/><path d="M18 12H9"/>`),
  // The desk lamp marks the person running the game.
  director: icon(html`<path d="M6 20h9"/><path d="M10 20 7 11l6-5"/><path d="m11 3 6 7c-3 2-6 1-8-2z" fill="currentColor"/>`),
  heart: icon(html`<path d="M12 20S4 15 4 9.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8 2.500C20 15 12 20 12 20z" fill="currentColor"/>`),
  heartLost: icon(html`<path d="M12 20S4 15 4 9.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8 2.500C20 15 12 20 12 20z"/>`),
  // A card handed on to someone else.
  joker: icon(html`<rect x="3" y="4" width="11" height="16" rx="2.500"/><path d="M8.500 8.500 11 12l-2.500 3.500L6 12z" fill="currentColor"/><path d="M17 9l4 3-4 3"/>`),
  cross: icon(html`<path d="m6 6 12 12M18 6 6 18"/>`),
  undo: icon(html`<path d="M8 5 4 9l4 4"/><path d="M4 9h10a5 5 0 0 1 0 10h-3"/>`),
  pause: icon(html`<path d="M8 5v14M16 5v14"/>`),
  restart: icon(html`<path d="M19 12a7 7 0 1 1-2.500-5.400"/><path d="M17 3v4h-4"/>`),
  back: icon(html`<path d="M19 12H6"/><path d="m11 6-6 6 6 6"/>`),
  next: icon(html`<path d="M5 12h13"/><path d="m13 6 6 6-6 6"/>`),
  swap: icon(html`<path d="M4 8h14l-3-3M20 16H6l3 3"/>`),
  skip: icon(html`<path d="m5 6 8 6-8 6z"/><path d="M18 6v12"/>`),
  end: icon(html`<path d="M6 21V4h11l-2 4 2 4H6"/>`),
  reveal: icon(html`<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.500"/>`),
  adjust: icon(html`<path d="M12 4v7M8.500 7.500h7M8.500 18h7"/>`),
  shuffle: icon(html`<path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c5 0 5-10 10-10h3"/><path d="m18 4 3 3-3 3M18 14l3 3-3 3"/>`),
  sound: icon(html`<path d="M4 9.500h4L13 5v14l-5-4.500H4z"/><path d="M16.500 9a4.500 4.500 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>`),
  mute: icon(html`<path d="M4 9.500h4L13 5v14l-5-4.500H4z"/><path d="m17 9.500 5 5M22 9.500l-5 5"/>`),
  up: icon(html`<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>`),
  down: icon(html`<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>`),
  crown: icon(html`<path d="M4 18V8l5 4 3-6 3 6 5-4v10z" fill="currentColor"/>`),
  search: icon(html`<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>`),
  scissors: icon(html`<circle cx="6.500" cy="6.500" r="2.500"/><circle cx="6.500" cy="17.500" r="2.500"/><path d="M8.500 8 20 18M8.500 16 20 6"/>`),
  bolt: icon(html`<path d="M13 3 5 14h6l-1 7 8-11h-6z" fill="currentColor"/>`),
  equal: icon(html`<path d="M6 9.500h12M6 14.500h12"/>`),
  lock: icon(html`<rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`),
  picture: icon(html`<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.500" cy="10" r="1.500"/><path d="m4 17 5-4 3 2.500 4-4.500 5 5"/>`),
  gamepad: icon(html`<path d="M7 7h10a5 5 0 0 1 5 5.500c0 6-4 6-6 2.500H8c-2 3.500-6 3.500-6-2.500A5 5 0 0 1 7 7z"/><path d="M8 9.500v3M6.500 11h3M16 11h.01"/>`),
  film: icon(html`<rect x="3" y="5" width="18" height="14" rx="2.500"/><path d="M7.500 5v14M16.500 5v14M3 9.700h4.500M3 14.300h4.500M16.500 9.700H21M16.500 14.300H21"/>`),
  music: icon(html`<path d="M9 17V5l10-2v12"/><circle cx="6.500" cy="17" r="2.500"/><circle cx="16.500" cy="15" r="2.500"/>`),
  bulb: icon(html`<path d="M9 17h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.500 10.900c.4.400.5 1.600.5 3.100h6c0-1.500.1-2.700.500-3.100A6 6 0 0 0 12 3z"/>`),
  globe: icon(html`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>`),
  cup: icon(html`<path d="M5 8h11v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M16 10h2a2.500 2.500 0 0 1 0 5h-2M8 5V3M12.500 5V3"/>`),
  half: icon(html`<circle cx="12" cy="12" r="8.500"/><path d="M12 3.500a8.500 8.500 0 0 1 0 17z" fill="currentColor"/>`),
  // A hat above two glasses.
  spy: icon(html`<path d="M7.500 9 9 4h6l1.500 5z" fill="currentColor"/><path d="M3 10h18"/><circle cx="7.500" cy="16" r="3"/><circle cx="16.500" cy="16" r="3"/><path d="M10.500 15.500c1-.8 2-.8 3 0"/>`),
  plus: icon(html`<path d="M12 5v14M5 12h14"/>`),
}

export const logo = html`<svg class="logo" viewBox="20 17 88 94" aria-hidden="true">
  <defs>
    <linearGradient id="logo-a" x2="1" y2="1"><stop stop-color="#c4f2ff"/><stop offset="1" stop-color="#3dbdf0"/></linearGradient>
    <linearGradient id="logo-b" x2="1" y2="1"><stop stop-color="#ffb055"/><stop offset="1" stop-color="#f4520f"/></linearGradient>
  </defs>
  <path d="M50 54h36a18 18 0 0 1 18 18v17a18 18 0 0 1-18 18H31a7 7 0 0 1-7-7v-8a7 7 0 0 1 7-7h43a5 5 0 0 0 5-5v-8H50z" fill="url(#logo-b)"/>
  <path d="M83 74H42a18 18 0 0 1-18-18V39a18 18 0 0 1 18-18h55a7 7 0 0 1 7 7v8a7 7 0 0 1-7 7H54a5 5 0 0 0-5 5v4h34a7 7 0 0 1 7 7v8a7 7 0 0 1-7 7z" fill="url(#logo-a)"/>
  <path d="M27 50V39a15 15 0 0 1 15-15h55" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.500" stroke-linecap="round"/>
</svg>`
