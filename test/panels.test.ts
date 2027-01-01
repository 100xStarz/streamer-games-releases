import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lastSeen, showTag } from '../src/ui/panels.ts'
import { gainOf, levels } from '../src/ui/sounds.ts'

test('the last time online reads like a person would say it', () => {
  const now = new Date(2027, 2, 29, 0, 10).getTime()
  assert.equal(lastSeen(new Date(2027, 2, 29, 0, 5).getTime(), now), 'heute, 00:05')
  // The night before had only 23 hours in Germany.
  assert.equal(lastSeen(new Date(2027, 2, 28, 1, 30).getTime(), now), 'gestern, 01:30')
  assert.equal(lastSeen(new Date(2026, 11, 24, 21, 40).getTime(), now), 'am 24.12.2026, 21:40')
  // The clock of this PC was set back.
  assert.equal(lastSeen(new Date(2027, 2, 30, 9, 0).getTime(), now), 'heute, 09:00')
})

test('a tag is shown in two halves', () => assert.equal(showTag('K7QM4XRD'), '#K7QM-4XRD'))

test('volume', () => {
  assert.equal(gainOf('effects'), 1)
  levels.effects = 50
  assert.equal(gainOf('effects'), 0.25)
  assert.equal(gainOf('voice'), 1)
  levels.all = 50
  assert.equal(gainOf('effects'), 0.0625)
  levels.all = 0
  assert.equal(gainOf('voice'), 0)
  levels.all = 100
  levels.muted = true
  assert.equal(gainOf('voice'), 0)
  levels.muted = false
  levels.effects = 100
})
