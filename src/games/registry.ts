import type { Game } from './game.ts'
import { Eingeschult } from './eingeschult/rules.ts'
import type { EingeschultView } from './eingeschult/rules.ts'
import { eingeschultScreen, eingeschultSound } from './eingeschult/screen.ts'
import { GleicheWelle, WAVE_MIN } from './gleichewelle/rules.ts'
import type { GleicheWelleView } from './gleichewelle/rules.ts'
import { gleicheWelleScreen, gleicheWelleSound } from './gleichewelle/screen.ts'
import { HoeherTiefer } from './hoehertiefer/rules.ts'
import type { HoeherTieferView } from './hoehertiefer/rules.ts'
import { hoeherTieferScreen, hoeherTieferSound } from './hoehertiefer/screen.ts'
import { ownQuestions, readyTasks } from './punktewand/own.ts'
import { Punktewand } from './punktewand/rules.ts'
import type { PunktewandView } from './punktewand/rules.ts'
import { punktewandScreen, punktewandSound } from './punktewand/screen.ts'
import { StadtLandFluss } from './stadtlandfluss/rules.ts'
import type { StadtLandFlussView } from './stadtlandfluss/rules.ts'
import { stadtLandFlussScreen, stadtLandFlussSound } from './stadtlandfluss/screen.ts'
import { Steilkurve } from './steilkurve/rules.ts'
import type { SteilkurveView } from './steilkurve/rules.ts'
import { steilkurveScreen, steilkurveSound } from './steilkurve/screen.ts'
import { Wackelkandidat } from './wackelkandidat/rules.ts'
import type { WackelkandidatView } from './wackelkandidat/rules.ts'
import { wackelkandidatScreen, wackelkandidatSound } from './wackelkandidat/screen.ts'
import { Werwoelfe, WOLVES_MIN } from './werwoelfe/rules.ts'
import type { WerwoelfeView } from './werwoelfe/rules.ts'
import { werwoelfeScreen } from './werwoelfe/screen.ts'

export const games: Game[] = [
  {
    id: 'punktewand',
    title: 'Punktewand',
    tagline: 'Fünf Kategorien nach Wahl und der Farbtreffer. Wer dran ist, antwortet zuerst, dann wird gebuzzert.',
    cover: new URL('./punktewand/cover.webp', import.meta.url).href,
    world: new URL('./punktewand/world.webp', import.meta.url).href,
    start: (used, seats, changed) => new Punktewand(used, seats, changed, ownQuestions(), readyTasks()),
    screen: (view, table) => punktewandScreen(view as PunktewandView, table),
    sound: (before, after) => punktewandSound(before as PunktewandView, after as PunktewandView),
  },
  {
    id: 'wackelkandidat',
    title: 'Wackelkandidat',
    tagline: 'Drei Herzen, ein Joker. Nach jeder Runde stimmt ihr ab, wer wackelt.',
    cover: new URL('./wackelkandidat/cover.webp', import.meta.url).href,
    world: new URL('./wackelkandidat/world.webp', import.meta.url).href,
    start: (used, seats) => new Wackelkandidat(used, seats),
    screen: (view, table) => wackelkandidatScreen(view as WackelkandidatView, table),
    sound: (before, after) => wackelkandidatSound(before as WackelkandidatView, after as WackelkandidatView),
  },
  {
    id: 'werwoelfe',
    title: 'Werwölfe',
    tagline: 'Geheime Rollen, lange Nächte. Eine Erzählstimme führt euch, alle spielen mit.',
    cover: new URL('./werwoelfe/cover.webp', import.meta.url).href,
    world: new URL('./werwoelfe/world.webp', import.meta.url).href,
    undirected: true,
    min: WOLVES_MIN,
    start: (_used, seats, changed) => new Werwoelfe(seats, changed),
    screen: (view, table) => werwoelfeScreen(view as WerwoelfeView, table),
    line: (view) => {
      const { line } = view as WerwoelfeView
      return line && { ...line, url: new URL(`./werwoelfe/voice/${line.id}.mp3`, import.meta.url).href }
    },
  },
  {
    id: 'hoehertiefer',
    title: 'Höher oder Tiefer',
    tagline: 'Zwei Dinge, ein Wert ist verdeckt. Liegt er höher oder tiefer? Allein, gegeneinander oder in Teams.',
    cover: new URL('./hoehertiefer/cover.webp', import.meta.url).href,
    world: new URL('./hoehertiefer/world.webp', import.meta.url).href,
    undirected: true,
    min: 1,
    // The tests have no storage.
    start: (_used, seats, changed) => new HoeherTiefer(seats, changed, (globalThis.localStorage as Storage | undefined) ?? {}),
    screen: (view, table) => hoeherTieferScreen(view as HoeherTieferView, table),
    sound: (before, after, you) => hoeherTieferSound(before as HoeherTieferView, after as HoeherTieferView, you),
  },
  {
    id: 'gleichewelle',
    title: 'Gleiche Welle',
    tagline: 'Eine geheime Zahl, ein Hinweis. Wie gut versteht sich euer Team?',
    cover: new URL('./gleichewelle/cover.webp', import.meta.url).href,
    world: new URL('./gleichewelle/world.webp', import.meta.url).href,
    undirected: true,
    min: WAVE_MIN,
    start: (used, seats, changed) => new GleicheWelle(used, seats, changed),
    screen: (view, table) => gleicheWelleScreen(view as GleicheWelleView, table),
    sound: (before, after) => gleicheWelleSound(before as GleicheWelleView, after as GleicheWelleView),
  },
  {
    id: 'stadtlandfluss',
    title: 'Stadt Land Fluss',
    tagline: 'Ein Buchstabe, eure eigenen Kategorien und die Uhr läuft. Wer zuerst fertig ist, ruft Stopp.',
    cover: new URL('./stadtlandfluss/cover.webp', import.meta.url).href,
    world: new URL('./stadtlandfluss/world.webp', import.meta.url).href,
    undirected: true,
    min: 2,
    start: (_used, seats, changed) => new StadtLandFluss(seats, changed),
    screen: (view, table) => stadtLandFlussScreen(view as StadtLandFlussView, table),
    sound: (before, after) => stadtLandFlussSound(before as StadtLandFlussView, after as StadtLandFlussView),
  },
  {
    id: 'steilkurve',
    title: 'Steilkurve',
    tagline: '30 Fragen, jede schwerer als die letzte. Vier Antworten, drei Joker, allein oder in Teams.',
    cover: new URL('./steilkurve/cover.webp', import.meta.url).href,
    world: new URL('./steilkurve/world.webp', import.meta.url).href,
    start: (used) => new Steilkurve(used),
    screen: (view, table) => steilkurveScreen(view as SteilkurveView, table),
    sound: (before, after, you) => steilkurveSound(before as SteilkurveView, after as SteilkurveView, you),
  },
  {
    id: 'eingeschult',
    title: 'Eingeschult',
    tagline: 'Von Klasse 1 bis 13, jede Antwort von Hand geschrieben. Drei Leben, und zweimal darfst du spicken.',
    cover: new URL('./eingeschult/cover.webp', import.meta.url).href,
    world: new URL('./eingeschult/world.webp', import.meta.url).href,
    start: (used, _seats, changed) => new Eingeschult(used, changed),
    screen: (view, table) => eingeschultScreen(view as EingeschultView, table),
    sound: (before, after, you) => eingeschultSound(before as EingeschultView, after as EingeschultView, you),
  },
]
