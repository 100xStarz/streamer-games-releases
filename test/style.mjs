// Screenshots of the sample screens. Usage: electron test/style.mjs [scene,people ...]
import { app, BrowserWindow } from 'electron'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const OUT = path.join(import.meta.dirname, '../test-output/style')
mkdirSync(OUT, { recursive: true })
app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'couchrunde-e2e-')))
app.commandLine.appendSwitch('disable-gpu')
app.on('window-all-closed', () => {})

const scenes = ['home-invite', 'library-invite', 'friends-empty', 'friends-3', 'friends-30', 'friends-30-edit', 'friends-news', 'friends-3-tag', 'friends-hidden', 'friends-closed', 'friends-elsewhere', 'library-asks', 'settings', 'settings-muted', 'settings-error', 'home', 'home-busy', 'home-error', 'library', 'library-12', 'setup', 'setup-empty', 'setup-full-end', 'setup-player', 'setup-player-some-end', 'setup-player-full', 'setup-search', 'setup-search-none', 'color', 'color-tall', 'color-result-tall', 'color-start', 'color-locked', 'color-knows', 'color-director', 'color-director-tall', 'color-result', 'color-result-tie', 'color-result-none', 'picture', 'picture-buzz', 'picture-solved', 'picture-director', 'board-mixed', 'ask-mixed', 'ask-mixed-director', 'adjust', 'ranking', 'board', 'board-director', 'board-mine', 'ask-mine', 'ask-other', 'ask-director', 'ask-offline', 'roster', 'roster-turn', 'roster-library', 'buzz', 'buzz-director', 'time-up', 'back-asks', 'back-off', 'back-buzz', 'back-shelf-asks', 'back-shelf-off', 'question-director', 'solved', 'turn', 'turn-mine', 'turn-director', 'joker', 'answered', 'hearts-adjust', 'vote', 'vote-director', 'vote-runoff', 'loss', 'reveal', 'reveal-decide', 'sudden', 'winner']
const wolves = ['w-setup', 'w-setup-guest', 'w-deal', 'w-asleep', 'w-amor', 'w-paar', 'w-wolf', 'w-pack', 'w-hexe', 'w-hexe-empty', 'w-seherin', 'w-seherin-done', 'w-morning', 'w-shot', 'w-day', 'w-day-host', 'w-vote', 'w-result', 'w-tie', 'w-last', 'w-dead', 'w-watch', 'w-paused', 'w-over', 'w-over-wolf']
// Every phase of the newer games with the smallest and the largest group.
const higher = ['h-setup', 'h-setup-guest', 'h-setup-teams', 'h-setup-teams-guest', 'h-pick', 'h-pick-guest', 'h-pick-watch', 'h-pick-teams', 'h-reveal', 'h-reveal-teams', 'h-over', 'h-over-teams'].flatMap((s) => [`${s},10`, `${s},4`]).concat(['h-setup-solo,2', 'h-pick-solo,2', 'h-reveal-solo,2', 'h-over-solo,2', 'h-pick,2', 'h-reveal,2', 'h-over,2'])
const wave = ['g-setup', 'g-setup-guest', 'g-clue-giver', 'g-clue-guesser', 'g-guess', 'g-guess-3', 'g-guess-4', 'g-guess-other', 'g-reveal', 'g-reveal-miss', 'g-skip', 'g-over'].flatMap((s) => [`${s},10`, `${s},4`])
const words = ['s-setup', 's-setup-10', 's-setup-guest', 's-search', 's-search-none', 's-draw', 's-write', 's-write-3', 's-write-full', 's-write-stopped', 's-write-mine', 's-write-watch', 's-review', 's-review-guest', 's-review-link', 's-standings', 's-over'].flatMap((s) => [`${s},10`, `${s},2`])
const steep = ['k-setup', 'k-setup-guest', 'k-teams', 'k-teams-guest', 'k-ask', 'k-ask-teams', 'k-ask-mine', 'k-ask-director', 'k-ask-watch', 'k-half', 'k-spy', 'k-spy-hidden', 'k-flash', 'k-adjust', 'k-adjust-reveal', 'k-reveal', 'k-reveal-teams', 'k-reveal-director', 'k-reveal-all', 'k-over', 'k-over-teams', 'k-over-director'].flatMap((s) => [`${s},10`, `${s},3`])
const crews = ['t-setup', 't-setup-teams', 't-setup-teams-full', 't-setup-teams-free', 't-setup-join', 't-setup-player', 't-board', 't-board-mine', 't-board-director', 't-adjust', 't-locked', 't-locked-director', 't-solved', 't-picture', 't-color', 't-color-result', 't-over', 't-over-director'].flatMap((s) => [`${s},10`, `${s},3`])
const school = ['e-setup', 'e-setup-guest', 'e-setup-few', 'e-class', 'e-class-first', 'e-class-director', 'e-write', 'e-write-long', 'e-write-done', 'e-write-full', 'e-write-closed', 'e-write-paused', 'e-spy', 'e-peek', 'e-peek-two', 'e-flash', 'e-flash-director', 'e-out', 'e-watch', 'e-write-director', 'e-write-director-long', 'e-life', 'e-marking', 'e-marking-long', 'e-marking-director', 'e-marking-director-long', 'e-marking-out', 'e-marking-watch', 'e-life-marking', 'e-final-ready', 'e-final-ready-director', 'e-final-run', 'e-final-run-director', 'e-final-done', 'e-final-done-director', 'e-final-none-director', 'e-over', 'e-over-director'].flatMap((s) => [`${s},10`, `${s},3`])
// The panel with wrong answers, open for every seat.
const panels = [...Array.from({ length: 9 }, (_, i) => `wrong-${i + 1},10`), 'wrong-all-1,10', 'wrong-all-5,10', 'wrong-all-9,10', 'wrong-1,3', 'wrong-2,3', 'wrong-all-2,3']
const wanted = process.argv.slice(2).filter((a) => a.includes(',')).concat(...['h-', 'g-', 's-', 'k-', 't-', 'e-'].map((k, i) => (process.argv.includes(k) ? [higher, wave, words, steep, crews, school][i] : [])))
const jobs = wanted.length ? wanted : scenes.flatMap((s) => [`${s},10`, `${s},3`]).filter((j) => !/^(vote|reveal).*,3$/.test(j)).concat(wolves.flatMap((s) => [`${s},10`, `${s},5`]), higher, wave, words, steep, crews, school, panels) // two candidates never vote
const problems = []

// Content outside the window, clipped text, and buttons or labels that overlap each other.
const CHECK = `(() => {
  const bad = []
  if (location.hash.includes('wrong') && !document.querySelector('.wrongs:popover-open li')) bad.push('no open panel')
  if (location.hash.includes('roster') && !document.querySelector('.roster:popover-open li')) bad.push('no open list')
  const panel = /^#(friends|settings)/.exec(location.hash)?.[1]
  if (panel && !document.querySelector('#' + panel + ':popover-open')) bad.push('no open panel')
  // The close button, the switches and the buttons of a panel end on one line, and the cross is in the middle.
  if (panel) {
    const close = document.querySelector('#' + panel + ' > header .tool'), box = close.getBoundingClientRect(), cross = close.querySelector('svg').getBoundingClientRect()
    if (Math.abs(box.left + box.right - cross.left - cross.right) > 0.4 || Math.abs(box.top + box.bottom - cross.top - cross.bottom) > 0.4) bad.push('cross not in the middle')
    for (const e of document.querySelectorAll('#' + panel + ' :is(.switch i, .does, form .secondary)')) if (Math.abs(e.getBoundingClientRect().right - box.right) > 1) bad.push('not in line with the close button ' + e.className)
  }
  const name = (e) => (e.getAttribute('class') || e.tagName) + ':' + e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 24)
  for (const e of document.querySelectorAll('#app *:not(.avatar *, .sky *, .reel div *)')) {
    const r = e.getBoundingClientRect()
    if (!r.width) continue
    // Inside the list of columns only the way it scrolls is free. Sideways and the list itself count like everything else.
    const scrolled = e.parentElement.closest('.columns, .chronicle, .inside')
    if (r.right > innerWidth + 1 || r.left < -1 || (!scrolled && (r.bottom > innerHeight + 1 || r.top < -1))) bad.push('outside ' + name(e))
    const box = e.parentElement.closest('button:not(.cover)')?.getBoundingClientRect()
    if (box && (r.left < box.left + 3 || r.right > box.right - 3)) bad.push('touches the button edge ' + name(e))
    if (e.matches('.markers i') && r.width < r.height - 1) bad.push('squashed marker ' + e.parentElement.children.length)
    const next = e.matches('.stepper button') && e.nextElementSibling?.getBoundingClientRect()
    if (next && next.left - r.right < 3) bad.push('no gap ' + name(e))
    if (e.matches('.desk, .panel, .panel header, .panel footer, .category, .round, .round > header, .countdown, .canvas, .knobs, .named, .copies, .copies li, .copies p, .turn, .block, .question, .board h2, .nameplate, .ranking li, .place > *, button:not(.cover), .answer, .wrongs, .roster, .rolecard, .mycard, .tale, .ending ul li, .setting, .member, .team, .item, .item h2, .value, .scores li, .crew, .crew .teamtag, .wave, .wave > header, .say, .say blockquote, .jokers .tool, .fields label, .fields span, .reply, .reply > p, .state, .acts, .steilkurve .stage, .asked, .option, .option span, .top, .number, .finder, .totals li, .ladder li, .marks > span, .left, .own, .flash p, .strip .tile .score, .drawer, .drawer > header, .drawer > footer, .inside > section, .drawer li, .does, .mytag, .edge, .invite, .blackboard, .chalk, .chalk h2, .pens, .ink, .over, .label, .peeked, .side, .verdict, .stamp, .peek figcaption, .large, .chances, .foot, .why, .tally, .plan, .beads li, .vote span') && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2)) bad.push('overflow ' + name(e))
  }
  for (const img of document.querySelectorAll('.picture img')) {
    const [r, box] = [img, img.parentElement].map((e) => e.getBoundingClientRect())
    if (!img.naturalWidth || r.height < 200 * innerWidth / 1280 || r.height > box.height + 1 || r.width > box.width + 1) bad.push('picture ' + [r.width, r.height].map(Math.round) + ' in ' + [box.width, box.height].map(Math.round))
  }
  for (const e of document.querySelectorAll('.ranking ol:not(.podium) li span')) if (e.scrollWidth > e.clientWidth + 1) bad.push('name runs into the points ' + name(e))
  // Every sheet of paper is 2:1, inside its place, painted unless nobody wrote on it, and large enough to read.
  const blank = [...document.querySelectorAll('canvas.paper')].filter((e) => !e.getContext('2d').getImageData(0, 0, e.width, e.height).data.some(Boolean)).length
  if (blank > 1) bad.push(blank + ' empty sheets')
  for (const e of document.querySelectorAll('.paper')) {
    const [r, box] = [e, e.parentElement].map((x) => x.getBoundingClientRect())
    const least = e.closest('.pad') ? 700 : e.closest('.peek') ? 200 : 220
    if (Math.abs(r.width / r.height - 2) > 0.02 || r.width > box.width + 1 || r.height > box.height + 1 || r.width < least * Math.min(innerWidth / 1280, innerHeight / 720)) bad.push('paper ' + [r.width, r.height].map(Math.round) + ' in ' + [box.width, box.height].map(Math.round))
  }
  // Every picture of a colour round is painted, large enough and inside its place.
  for (const e of document.querySelectorAll('.round .big > *')) {
    const [r, box] = [e, e.parentElement].map((x) => x.getBoundingClientRect())
    const big = !e.closest('.copies')
    if (r.height > box.height + 1 || r.width > box.width + 1 || Math.max(r.width, r.height) < (big ? 230 : 48) * innerWidth / 1280) bad.push('colour picture ' + [r.width, r.height].map(Math.round) + ' in ' + [box.width, box.height].map(Math.round))
    if (e.tagName === 'CANVAS' && !e.getContext('2d').getImageData(e.width >> 1, e.height >> 1, 1, 1).data[3]) bad.push('empty canvas')
  }
  // The start page has no header, but nothing that can be pressed or filled in may lie on something else.
  const home = [...document.querySelectorAll('.home :is(button, input:not([type=radio]), .part, legend, label:not(.part))')].map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width)
  for (const [i, [e, r]] of home.entries()) for (const [f, q] of home.slice(i + 1)) {
    if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) bad.push('overlap ' + name(e) + ' and ' + name(f))
  }
  if (home.length) return bad.slice(0, 4)
  const header = document.querySelector('header')
  if (!header.querySelector('.lead > .back')) bad.push('no back button')
  const row = [...header.querySelectorAll('.lead > *, .lead ~ .phase, .room, .tools > button')].map((e) => [e, e.getBoundingClientRect()])
  for (const [i, [e, r]] of row.entries()) {
    if (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2) bad.push('cut off in the header ' + name(e))
    if (i && r.left < row[i - 1][1].right - 1) bad.push('overlap in the header ' + name(e))
    if (r.height > 60 * innerWidth / 1280) bad.push('too tall in the header ' + name(e))
  }
  const list = document.querySelector('.punktewand .columns')
  if (list) {
    const end = list.scrollHeight - list.clientHeight
    const name = list.dataset.key
    if ((end < 200 && !/Bilder|search/.test(name)) || list.scrollWidth > list.clientWidth) bad.push('the list does not scroll, or sideways')
    if (Math.abs(list.scrollTop - (location.hash.includes('-end') ? end : 0)) > 2) bad.push('the list is at ' + list.scrollTop + ' of ' + end)
    if (list.querySelectorAll('button').length !== { 'columns-Bilderrätsel': 8, 'columns-Gaming': 9 * 7 + 4, 'columns-Musik & Netz': 9 * 6 + 4, 'columns-search': location.hash.includes('none') ? 0 : 7 }[name]) bad.push('columns missing in ' + name)
    if (document.querySelectorAll('.group').length !== 7) bad.push('groups missing')
  }
  return bad.slice(0, 4)
})()`

async function shoot(job) {
  const w = new BrowserWindow({ show: false, useContentSize: true, width: 1280, height: 720, webPreferences: { backgroundThrottling: false } })
  w.webContents.on('console-message', (e) => e.level === 'error' && console.log(job, e.message))
  await w.loadFile(path.join(import.meta.dirname, '../test-output/style-build/index.html'), { hash: job })
  for (const [x, y] of [[1280, 720], [2560, 1440]]) {
    w.setContentSize(x, y)
    await new Promise((r) => setTimeout(r, 1300))
    const shown = /-(asks|off),/.exec(job)?.[1] ?? 'on'
    for (const back of ['on', 'off', 'asks', shown]) {
      for (const p of await w.webContents.executeJavaScript(`showBack('${back}'); ${CHECK}`)) problems.push(`${job} ${x} back ${back}: ${p}`)
    }
    // Without a GPU the first capture of a resized hidden window can lack the video pictures.
    await w.webContents.capturePage(undefined, { stayHidden: true })
    await new Promise((r) => setTimeout(r, 300))
    const image = await w.webContents.capturePage(undefined, { stayHidden: true })
    writeFileSync(path.join(OUT, `${job.replace(',', '-')}-${x}x${y}.png`), image.toPNG())
  }
  // The smallest window the app allows. Only checked, not kept as a picture.
  w.setContentSize(1100, 660)
  await new Promise((r) => setTimeout(r, 500))
  for (const back of ['on', 'asks']) for (const p of await w.webContents.executeJavaScript(`showBack('${back}'); ${CHECK}`)) problems.push(`${job} 1100 back ${back}: ${p}`)
  // With reduced motion nothing may move, only fade.
  w.webContents.debugger.attach()
  await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const moving = await w.webContents.executeJavaScript(`(() => {
    const app = document.querySelector('#app'); app.replaceWith(app.cloneNode(true))
    const anims = document.getAnimations()
    return [anims.length, anims.filter((a) => a.effect.getKeyframes().some((k) => k.transform && k.transform !== 'none')).length,
      [...document.querySelectorAll('button, .tile')].filter((e) => /transform|translate/.test(getComputedStyle(e).transitionProperty)).length]
  })()`)
  if (!moving[0] || moving[1] || moving[2]) problems.push(`${job} reduced motion: ${moving}`)
  w.destroy()
}

app.whenReady().then(async () => {
  const queue = [...jobs]
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let job; (job = queue.shift()); ) await shoot(job)
  }))
  console.log(problems.length ? problems.join('\n') : `PASS ${jobs.length * 2} screenshots, nothing clipped or outside`)
  app.exit(problems.length ? 1 : 0)
}).catch((e) => {
  // Without this a mistake in the check would hang instead of failing.
  console.log('FAIL', e)
  app.exit(1)
})
