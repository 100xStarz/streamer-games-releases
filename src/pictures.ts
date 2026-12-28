import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import colorBank from './games/punktewand/colors.json' with { type: 'json' }
import pictureBank from './games/punktewand/pictures.json' with { type: 'json' }

/** A picture the host put into the private folder. */
export interface OwnFile {
  file: string
  category: string
  value: number
  answer: string
}

const HELP = `Eigene Bilder für die Punktewand

1. Lege das Bild in den Ordner seiner Kategorie, zum Beispiel "Wohnzimmer".
2. Nenne es nach Punktwert und Antwort: "300 Die Simpsons.jpg"
   Der Wert ist 100, 200, 300, 400 oder 500. Möglich sind jpg, png und webp.
3. Eröffne eine neue Lobby. Dort kommen deine Bilder zuerst dran.

Die Bilder bleiben auf deinem PC. Nur wer in deiner Lobby ist, bekommt ein Bild,
und zwar erst, wenn seine Frage geöffnet wird. Den Dateinamen sieht niemand.
Bilder mit einem anderen Namen werden übersprungen.

Der Ordner "Farbtreffer" gehört zur letzten Spalte. Seine Bilder sind schon fertig
vorbereitet: Kopiere den ganzen Ordner von jemandem, der ihn hat.
`

const COLORS = 'Farbtreffer'

/** Answers the page: the list of the host's own pictures, or one of them. */
export async function answerPictures(root: string, pathname: string) {
  const wanted = decodeURIComponent(pathname).slice('/pictures/'.length)
  const list: OwnFile[] = []
  for (const { id, name } of pictureBank.categories) {
    await mkdir(path.join(root, name), { recursive: true })
    for (const file of await readdir(path.join(root, name))) {
      const m = /^([1-5]00)[ _-]+(.*\S)\s*\.(?:jpe?g|png|webp)$/i.exec(file)
      if (m) list.push({ file: `${name}/${file}`, category: id, value: Number(m[1]), answer: m[2]! })
    }
  }
  await mkdir(path.join(root, COLORS), { recursive: true })
  if (!wanted) {
    await writeFile(path.join(root, 'So gehts.txt'), HELP.replaceAll('\n', '\r\n'))
    return Response.json(list)
  }
  // Only listed files, so no address can reach anything else on the PC.
  const color = /^Farbtreffer\/(farbe-\d{3})-(?:grau|maske|voll)\.webp$/.exec(wanted)
  if (!list.some((x) => x.file === wanted) && !colorBank.tasks.some((t) => !t.free && t.file === color?.[1])) return new Response(null, { status: 404 })
  return readFile(path.join(root, wanted)).then((data) => new Response(data), () => new Response(null, { status: 404 }))
}
