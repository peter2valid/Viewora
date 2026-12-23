import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { createWalkHint, WALK_HINT_DELAY_MS, WALK_HINT_LONG_DRAG_MS, WALK_HINT_READ_MS, WALK_HINT_SHOW_MS } from '../shared/utils/walkHint.ts'

function setup(canShow = () => true) {
  mock.timers.reset()
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const log: string[] = []
  const hint = createWalkHint({ canShow, setVisible: on => log.push(on ? 'show' : 'hide'), onDone: () => log.push('done'), now: () => Date.now() })
  return { log, hint, wait: (ms: number) => mock.timers.tick(ms) }
}

test('comes 2 s after the first swipe, then leaves by itself for good', () => {
  const { log, hint, wait } = setup()
  wait(60000); assert.deepEqual(log, []) // nobody touched the picture: the swipe hint's turn
  hint.down(); wait(700); hint.up()
  wait(WALK_HINT_DELAY_MS - 1); assert.deepEqual(log, [])
  wait(1); assert.deepEqual(log, ['show'])
  wait(WALK_HINT_SHOW_MS); assert.deepEqual(log, ['show', 'hide', 'done'])
  hint.down(); hint.up(); wait(60000); assert.equal(log.length, 3)
})

test('more swiping does not push it back, even with a finger down', () => {
  const { log, hint, wait } = setup()
  hint.down(); wait(300); hint.up()
  for (let i = 0; i < 4; i++) { wait(200); hint.down(); wait(250); hint.up() } // 1.8 s of swiping
  hint.down(); wait(199); assert.deepEqual(log, [])
  wait(1); assert.deepEqual(log, ['show'])
})

test('one long first drag does not hold it off', () => {
  const { log, hint, wait } = setup()
  hint.down(); wait(WALK_HINT_LONG_DRAG_MS); assert.deepEqual(log, ['show'])
  hint.up(); wait(100); assert.deepEqual(log, ['show'])
  const b = setup() // lifted just before: the earlier of the two
  b.hint.down(); b.wait(3500); b.hint.up(); b.wait(500); assert.deepEqual(b.log, ['show'])
})

test('swiping does not take it away before it can be read, then does', () => {
  const { log, hint, wait } = setup()
  hint.down(); hint.up(); wait(WALK_HINT_DELAY_MS)
  wait(500); hint.down(); hint.up(); assert.deepEqual(log, ['show'])
  wait(WALK_HINT_READ_MS); hint.down(); assert.deepEqual(log, ['show', 'hide', 'done'])
})

test('walking by an arrow first means it never shows', () => {
  const { log, hint, wait } = setup()
  hint.down(); hint.up(); wait(1000); hint.walked(); wait(60000)
  assert.deepEqual(log, ['done'])
})

test('holds back while the arrows are covered', () => {
  let free = false
  const { log, hint, wait } = setup(() => free)
  hint.down(); hint.up(); wait(10000); assert.deepEqual(log, [])
  free = true; wait(250); assert.deepEqual(log, ['show'])
  hint.interrupt(); assert.deepEqual(log, ['show', 'hide'])
  hint.destroy(); wait(60000); assert.deepEqual(log, ['show', 'hide'])
})
