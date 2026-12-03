import test from 'node:test'
import assert from 'node:assert/strict'
import { createEditorHistory } from '../features/editor/history/editorHistory'
import { changedFields, diffById, reversed } from '../features/editor/history/editorDiff'

test('undo / redo run in order and move between the stacks', async () => {
  const h = createEditorHistory()
  let v = 0
  h.push({ label: 'one', undo: async () => { v -= 1 }, redo: async () => { v += 1 } }); v = 1
  h.push({ label: 'two', undo: async () => { v -= 10 }, redo: async () => { v += 10 } }); v = 11
  assert.equal(h.undoLabel.value, 'two')
  assert.equal(await h.undo(), 'two'); assert.equal(v, 1)
  assert.equal(await h.undo(), 'one'); assert.equal(v, 0)
  assert.equal(h.canUndo.value, false)
  assert.equal(await h.redo(), 'one'); assert.equal(v, 1)
  // a new change clears what could be redone
  h.push({ label: 'three', undo: async () => {}, redo: async () => {} })
  assert.equal(h.canRedo.value, false)
})

test('a replay does not record itself; a failed undo is dropped', async () => {
  const h = createEditorHistory()
  h.push({ label: 'a', undo: async () => { h.push({ label: 'inner', undo: async () => {}, redo: async () => {} }) }, redo: async () => {} })
  await h.undo()
  assert.equal(h.canUndo.value, false)
  h.push({ label: 'bad', undo: async () => { throw new Error('x') }, redo: async () => {} })
  await assert.rejects(h.undo())
  assert.equal(h.canUndo.value, false)
})

test('ids made again under a new id are followed', () => {
  const h = createEditorHistory()
  h.alias('a', 'b'); h.alias('b', 'c')
  assert.equal(h.resolve('a'), 'c')
  assert.equal(h.resolve('z'), 'z')
})

test('diff finds added, removed and changed rows', () => {
  const key = (t: { id: string; v: number }) => String(t.v)
  const d = diffById([{ id: '1', v: 1 }, { id: '2', v: 2 }], [{ id: '2', v: 3 }, { id: '3', v: 4 }], key)
  assert.deepEqual(d, [
    { before: { id: '1', v: 1 }, after: null },
    { before: { id: '2', v: 2 }, after: { id: '2', v: 3 } },
    { before: null, after: { id: '3', v: 4 } },
  ])
  assert.deepEqual(reversed(d)[0], { before: { id: '3', v: 4 }, after: null })
  assert.deepEqual(changedFields({ name: 'a', y: 1 }, { name: 'b', y: 1 }, ['name', 'y']), { name: 'b' })
})
