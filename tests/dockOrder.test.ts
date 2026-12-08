import test from 'node:test'
import assert from 'node:assert/strict'
import { dockSections, edgeState, orderWithEdge } from '../features/editor/dockOrder.ts'

const flat = ['a', 'b', 'c', 'd'].map(id => ({ id }))

test('no categories: moves across the whole tour', () => {
  assert.deepEqual(orderWithEdge(flat, 'd', 'start'), ['d', 'a', 'b', 'c'])
  assert.deepEqual(orderWithEdge(flat, 'a', 'end'), ['b', 'c', 'd', 'a'])
  assert.equal(orderWithEdge(flat, 'a', 'start'), null)
  assert.equal(orderWithEdge(flat, 'zz', 'start'), null)
})

// Tour order interleaves categories; the dock groups them by first scene.
const grouped = [
  { id: 'r1', group: 'Rooms' },
  { id: 'x1', group: null },
  { id: 'k1', group: 'Kitchen' },
  { id: 'r2', group: 'Rooms' },
  { id: 'k2', group: 'Kitchen' },
  { id: 'r3', group: 'Rooms' },
]

test('sections follow first appearance and keep tour order inside', () => {
  assert.deepEqual(dockSections(grouped).map(s => [s.key, s.items.map(i => i.id)]), [
    ['Rooms', ['r1', 'r2', 'r3']],
    ['__none', ['x1']],
    ['Kitchen', ['k1', 'k2']],
  ])
})

test('with categories: moves within its own category', () => {
  assert.deepEqual(orderWithEdge(grouped, 'r3', 'start'), ['r3', 'r1', 'r2', 'x1', 'k1', 'k2'])
  assert.deepEqual(orderWithEdge(grouped, 'k1', 'end'), ['r1', 'r2', 'r3', 'x1', 'k2', 'k1'])
  assert.equal(orderWithEdge(grouped, 'x1', 'end'), null)
})

test('edgeState reports first / last within the category', () => {
  assert.deepEqual(edgeState(grouped, 'r2'), { first: false, last: false, group: 'Rooms', size: 3 })
  assert.deepEqual(edgeState(grouped, 'k2'), { first: false, last: true, group: 'Kitchen', size: 2 })
  assert.equal(edgeState(grouped, 'nope'), null)
})
