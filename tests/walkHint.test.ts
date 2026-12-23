import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { createWalkHint, walkHintDelay, WALK_HINT_LATE_MS, WALK_HINT_LATE_QUIET_MS, WALK_HINT_QUIET_MS, WALK_HINT_READ_MS, WALK_HINT_SHOW_MS } from '../shared/utils/walkHint.ts'

function setup(canShow = () => true) {
  mock.timers.reset()
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const log: string[] = []
  const hint = createWalkHint({ canShow, setVisible: on => log.push(on ? 'show' : 'hide'), onDone: () => log.push('done'), now: () => Date.now() })
  return { log, hint, wait: (ms: number) => mock.timers.tick(ms) }
}

test('waits for a pause after the first swipe, then leaves by itself for good', () => {
  const { log, hint, wait } = setup()
  wait(60000); assert.deepEqual(log, []) // nobody touched the picture: the swipe hint's turn
  hint.down(); wait(700); hint.up()
  wait(WALK_HINT_QUIET_MS - 1); assert.deepEqual(log, [])
  wait(1); assert.deepEqual(log, ['show'])
  wait(WALK_HINT_SHOW_MS); assert.deepEqual(log, ['show', 'hide', 'done'])
  hint.down(); hint.up(); wait(60000); assert.equal(log.length, 3)
})

test('never appears while a finger is down, and each new swipe restarts the wait', () => {
  const { log, hint, wait } = setup()
  hint.down(); wait(6000); assert.deepEqual(log, [])
  hint.up(); wait(2000); hint.down(); wait(300); hint.up(); wait(900)
  assert.deepEqual(log, [])
  wait(200); assert.deepEqual(log, ['show']) // over 8 s of looking around: 1 s of rest is enough
})

test('the wait gets shorter for someone who keeps swiping', () => {
  assert.equal(walkHintDelay(500), WALK_HINT_QUIET_MS)
  assert.equal(walkHintDelay(WALK_HINT_LATE_MS), WALK_HINT_LATE_QUIET_MS)
})

test('walking by an arrow first means it never shows', () => {
  const { log, hint, wait } = setup()
  hint.down(); hint.up(); wait(1000); hint.walked(); wait(60000)
  assert.deepEqual(log, ['done'])
})

test('touched away before it could be read, it comes back; once read, it does not', () => {
  const { log, hint, wait } = setup()
  hint.down(); hint.up(); wait(WALK_HINT_QUIET_MS)
  wait(300); hint.down(); hint.up()
  assert.deepEqual(log, ['show', 'hide'])
  wait(WALK_HINT_QUIET_MS); wait(WALK_HINT_READ_MS); hint.down()
  assert.deepEqual(log, ['show', 'hide', 'show', 'hide', 'done'])
})

test('holds back while the arrows are covered', () => {
  let free = false
  const { log, hint, wait } = setup(() => free)
  hint.down(); hint.up(); wait(10000); assert.deepEqual(log, [])
  free = true; wait(500); assert.deepEqual(log, ['show'])
  hint.interrupt(); assert.deepEqual(log, ['show', 'hide'])
  hint.destroy(); wait(60000); assert.deepEqual(log, ['show', 'hide'])
})
