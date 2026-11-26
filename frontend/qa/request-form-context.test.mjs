import assert from 'node:assert/strict'
import test from 'node:test'

let onSubmit
globalThis.document = { addEventListener: (_type, listener) => { onSubmit = listener } }
globalThis.HTMLFormElement = class HTMLFormElement {}
const { getSubmittingForm } = await import('../src/request-form-context.ts')

test('keeps the origin through capture/bubble microtask checkpoints, not subsequent requests', async () => {
  const form = new HTMLFormElement()
  const event = { target: form, eventPhase: 1 }
  onSubmit(event)
  await Promise.resolve()
  event.eventPhase = 3
  assert.equal(getSubmittingForm(), form)
  event.eventPhase = 0
  assert.equal(getSubmittingForm(), null)
})

test('a new concurrent submission has its own request origin', () => {
  const first = new HTMLFormElement()
  const second = new HTMLFormElement()
  const one = { target: first, eventPhase: 1 }
  onSubmit(one)
  const capturedFirst = getSubmittingForm()
  one.eventPhase = 0
  const two = { target: second, eventPhase: 1 }
  onSubmit(two)
  assert.equal(capturedFirst, first)
  assert.equal(getSubmittingForm(), second)
  two.eventPhase = 0
  assert.equal(getSubmittingForm(), null)
})
