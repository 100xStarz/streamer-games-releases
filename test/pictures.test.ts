import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { ownQuestions } from '../src/games/punktewand/own.ts'
import type { PunktewandView } from '../src/games/punktewand/rules.ts'
import { Host } from '../src/net/host.ts'
import { sentPicture, takePicture } from '../src/net/pictures.ts'
import type { ToClient } from '../src/net/protocol.ts'
import { answerPictures } from '../src/pictures.ts'
import { BaseClient } from './client.ts'

test('the private folder lists only well named pictures and gives out nothing else', async () => {
  const root = path.join(mkdtempSync(path.join(tmpdir(), 'pictures-')), 'Bilder')
  assert.deepEqual(await (await answerPictures(root, '/pictures/')).json(), [])
  for (const name of ['300 Die Simpsons.jpg', '100_Friends.WEBP', '600 Zu viel.jpg', 'Ohne Wert.jpg', '200 Text.txt']) writeFileSync(path.join(root, 'Wohnzimmer', name), name)
  writeFileSync(path.join(root, '100 Geheim.jpg'), 'x')
  assert.deepEqual(await (await answerPictures(root, '/pictures/')).json(), [
    { file: 'Wohnzimmer/100_Friends.WEBP', category: 'wohnzimmer', value: 100, answer: 'Friends' },
    { file: 'Wohnzimmer/300 Die Simpsons.jpg', category: 'wohnzimmer', value: 300, answer: 'Die Simpsons' },
  ])
  assert.equal(await (await answerPictures(root, `/pictures/${encodeURIComponent('Wohnzimmer/300 Die Simpsons.jpg')}`)).text(), '300 Die Simpsons.jpg')
  for (const bad of ['100 Geheim.jpg', 'So gehts.txt', 'Wohnzimmer/../100 Geheim.jpg', 'Wohnzimmer/200 Text.txt', '../x']) {
    assert.equal((await answerPictures(root, `/pictures/${encodeURIComponent(bad)}`)).status, 404, bad)
  }
})

test('an own picture comes first, reaches everyone once it is open, and gives nothing away', (t) => {
  const data = 'QUJD'.repeat(10_000)
  ownQuestions().push({ id: 'own-Wohnzimmer/100 Geheimserie.jpg', category: 'wohnzimmer', value: 100, question: 'Aus welcher Serie?', answer: 'Geheimserie', accepted: [], image: 'zufall', data })
  t.after(() => ownQuestions().pop())
  const host = new Host('ABC234', { load: () => [], save() {} })
  const [anna, ben, cem, dora] = ['Anna', 'Ben', 'Cem', 'Dora'].map((n) => new BaseClient(host, n)) as [BaseClient, BaseClient, BaseClient, BaseClient]
  t.after(() => host.end())
  host.receive(anna, { t: 'game', id: 'punktewand' })
  host.receive(anna, { t: 'director', id: dora.id })
  host.receive(anna, { t: 'start' })
  dora.act('pick', { id: 'wohnzimmer' })
  dora.act('shuffle')
  dora.act('begin')
  const parts = (c: BaseClient) => c.got.filter((m): m is Extract<ToClient, { t: 'picture' }> => m.t === 'picture')
  for (const c of [anna, ben, cem, dora]) assert.equal(parts(c).length, 0, 'nothing is sent before the question is open')

  dora.act('open', { category: 0, value: 100 })
  dora.act('wrong')
  ben.act('buzz')
  const late = new BaseClient(host, 'Emil')
  for (const c of [anna, ben, cem, dora, late]) {
    assert.equal(parts(c).map((m) => m.data).join(''), data, 'whole and only once')
    assert.ok(parts(c).every((m) => JSON.stringify(m).length < 16_300), 'fits the channel')
    assert.equal((c.state.view.game as PunktewandView).question!.image, 'zufall')
    if (c !== dora) assert.ok(!JSON.stringify(c.got).includes('Geheimserie'))
  }
  // Half a picture, then a new connection starts over.
  takePicture(parts(ben)[0]!)
  for (const m of parts(ben)) takePicture(m)
  assert.equal(sentPicture('zufall'), `data:image/webp;base64,${data}`)
  assert.equal(sentPicture('bild-001.webp'), '')
  dora.act('reveal')
  assert.equal((ben.state.view.game as PunktewandView).question!.answer, 'Geheimserie')
})
