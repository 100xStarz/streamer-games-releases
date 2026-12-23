import type { Game } from './game.ts'
import { Punktewand, punktewandTopics } from './punktewand/rules.ts'
import type { PunktewandView } from './punktewand/rules.ts'
import { punktewandScreen, punktewandSound } from './punktewand/screen.ts'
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
    tagline: 'Sechs Kategorien, dreißig Felder. Wer dran ist, antwortet zuerst, dann wird gebuzzert.',
    cover: new URL('./punktewand/cover.webp', import.meta.url).href,
    topics: punktewandTopics,
    start: (used, _seats, topicId) => new Punktewand(used, topicId),
    screen: (view, table) => punktewandScreen(view as PunktewandView, table),
    sound: (before, after) => punktewandSound(before as PunktewandView, after as PunktewandView),
  },
  {
    id: 'wackelkandidat',
    title: 'Wackelkandidat',
    tagline: 'Drei Herzen, ein Joker. Nach jeder Runde stimmt ihr ab, wer wackelt.',
    cover: new URL('./wackelkandidat/cover.webp', import.meta.url).href,
    start: (used, seats) => new Wackelkandidat(used, seats),
    screen: (view, table) => wackelkandidatScreen(view as WackelkandidatView, table),
    sound: (before, after) => wackelkandidatSound(before as WackelkandidatView, after as WackelkandidatView),
  },
  {
    id: 'werwoelfe',
    title: 'Werwölfe',
    tagline: 'Geheime Rollen, lange Nächte. Eine Erzählstimme führt euch, alle spielen mit.',
    cover: new URL('./werwoelfe/cover.webp', import.meta.url).href,
    undirected: true,
    min: WOLVES_MIN,
    start: (_used, seats, _topicId, changed) => new Werwoelfe(seats, changed),
    screen: (view, table) => werwoelfeScreen(view as WerwoelfeView, table),
    line: (view) => {
      const { line } = view as WerwoelfeView
      return line && { ...line, url: new URL(`./werwoelfe/voice/${line.id}.mp3`, import.meta.url).href }
    },
  },
]
