import assert from 'node:assert/strict'
import test from 'node:test'
import { auditSummary } from '../src/action-audit-display.ts'

const entry = {
  id: 1, action: 'PUT api/admin/users/{user}', target_type: 'users', target_id: '42',
  actor_id: 7, outcome: 'success', before: '[]', after: '[]', created_at: '2026-11-24T12:00:00Z',
}

test('known account routes show a clear action, distinct actor and target, and no empty evidence', () => {
  const expected = { action: 'Actualizó una cuenta', target: 'Cuenta institucional n.º 42', actor: 'Cuenta n.º 7', outcome: 'Completada', changes: [] }
  assert.deepEqual(auditSummary(entry), expected)
  assert.deepEqual(auditSummary({ ...entry, action: 'PATCH /api/admin/users/{user}' }), expected)
})

test('failed actions describe the attempt without inventing an actor, target number, or success', () => {
  const result = auditSummary({ ...entry, actor_id: null, target_type: 'endpoint', target_id: null, outcome: 'failed', after: '{"http_status":422}' })
  assert.deepEqual(result, { action: 'Intentó actualizar una cuenta', target: 'Cuenta institucional', actor: 'Sin cuenta identificada', outcome: 'No completada', changes: [] })
  assert.equal(auditSummary({ ...entry, outcome: 'other' }).outcome, 'Resultado no disponible')
})

test('safe scalar changes, new values, and no-ops are rendered in Spanish', () => {
  assert.deepEqual(auditSummary({ ...entry, before: '{"role":"student","is_active":true,"version":2}', after: '{"role":"teacher","is_active":false,"version":2}' }).changes, [
    'Estado de la cuenta: de «Activa» a «Deshabilitada».',
    'Perfil: de «Estudiante» a «Docente».',
  ])
  assert.deepEqual(auditSummary({ ...entry, after: '{"status":"in_review","is_visible":1,"sort_order":3}' }).changes, [
    'Estado: «En revisión».', 'Visibilidad: «Visible».', 'Orden de presentación: «3».',
  ])
})

test('unknown routes, arbitrary values, UUIDs and malformed evidence never reach presentation', () => {
  const hidden = 'fixture-private-value'
  const uuid = '64ed4660-4862-4a03-9a20-0f1ae1b20bd4'
  const result = auditSummary({
    ...entry, action: `PUT api/unknown/${hidden}`, target_id: uuid, correlation_id: uuid,
    after: JSON.stringify({ role: hidden, password: hidden, current_release_id: uuid, status: { text: hidden } }),
  })
  assert.deepEqual(result.changes, [])
  assert.doesNotMatch(JSON.stringify(result), new RegExp(`${hidden}|${uuid}|api/unknown`))
  assert.deepEqual(auditSummary({ ...entry, before: 'not JSON', after: '{"role":"teacher"}' }).changes, [])
})
