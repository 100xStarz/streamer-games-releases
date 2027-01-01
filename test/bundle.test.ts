import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { bundle } from '../src/net/bundle.ts'

function setup() {
  mock.timers.enable({ apis: ['setTimeout'] })
  const sent: any[] = []
  const pc = Object.assign(new EventTarget(), { iceGatheringState: 'gathering', localDescription: { type: 'answer', sdp: 'bare' } })
  const peer = { socket: { send: (m: any) => sent.push(m) }, getConnection: (_dst: string, id: string) => (id === 'c1' ? { peerConnection: pc } : null) }
  bundle(peer as any)
  const send = (type: string, connectionId = 'c1') => peer.socket.send({ type, dst: 'guest', payload: { connectionId, sdp: 'early', type: 'data' } })
  return { sent, pc, send }
}

test('an answer waits for the addresses and carries them all', () => {
  const { sent, pc, send } = setup()
  send('ANSWER')
  for (let i = 0; i < 15; i++) send('CANDIDATE')
  assert.equal(sent.length, 0)
  Object.assign(pc, { iceGatheringState: 'complete', localDescription: { type: 'answer', sdp: 'with 15' } })
  pc.dispatchEvent(new Event('icegatheringstatechange'))
  mock.timers.tick(1000)
  assert.deepEqual(sent, [{ type: 'ANSWER', dst: 'guest', payload: { connectionId: 'c1', type: 'data', sdp: { type: 'answer', sdp: 'with 15' } } }])
  mock.timers.reset()
})

test('a slow address does not hold up the rest and still arrives', () => {
  const { sent, send } = setup()
  send('OFFER')
  send('CANDIDATE')
  mock.timers.tick(500)
  send('CANDIDATE')
  assert.deepEqual(sent.map((m) => m.type), ['OFFER', 'CANDIDATE'])
  mock.timers.reset()
})

test('everything else passes at once', () => {
  const { sent, pc, send } = setup()
  send('LEAVE')
  send('ANSWER', 'unknown')
  pc.iceGatheringState = 'complete'
  send('ANSWER')
  assert.equal(sent.length, 3)
  mock.timers.reset()
})
