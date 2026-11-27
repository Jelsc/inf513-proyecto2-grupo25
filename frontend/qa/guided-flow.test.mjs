import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { displayValue, fieldStage, nextStage } from '../src/guided-form-model.ts'

const steps = [
  { title: 'Metadata', fields: ['title', 'keywords'], help: '' },
  { title: 'Authors', fields: ['authors', 'career_unit'], help: '' },
]

test('invalid stages do not advance; successful progression is bounded', () => {
  assert.equal(nextStage(0, 2, false), 0)
  assert.equal(nextStage(0, 2, true), 1)
  assert.equal(nextStage(2, 2, true), 2)
})
test('nested API errors map back to their owning stage', () => {
  assert.equal(fieldStage(steps, 'authors.0.name'), 1)
  assert.equal(fieldStage(steps, 'keywords.3'), 0)
  assert.equal(fieldStage(steps, 'unknown'), -1)
})
test('review redacts passwords and handles empty optional data', () => {
  assert.equal(displayValue('not-a-real-secret', true), 'Contraseña ingresada (no se muestra).')
  assert.equal(displayValue('', true), 'Sin cambios.')
  assert.equal(displayValue(['A', 'B']), 'A · B')
})
test('stage changes keep fieldsets mounted; no client storage or automatic reset', () => {
  const source = readFileSync(new URL('../src/GuidedForm.tsx', import.meta.url), 'utf8')
  assert.match(source, /groups\.map/)
  assert.match(source, /hidden=\{stage !== index\}/)
  assert.doesNotMatch(source, /localStorage|sessionStorage|\.reset\(/)
  assert.match(source, /onSubmit\(event\)/)
})
test('creation still uses original API fields and persist-first identity', () => {
  const source = readFileSync(new URL('../src/ProductCatalog.tsx', import.meta.url), 'utf8')
  for (const field of ['product_type_id', 'research_line_id', 'subject_area_id', 'title', 'authors', 'career_unit', 'production_year', 'summary', 'keywords']) assert.match(source, new RegExp(`${field}:`))
  assert.match(source, /const target = savedProduct \?\? editing/)
  assert.match(source, /method: target \? 'PUT' : 'POST'/)
  assert.match(source, /setSavedProduct\(result\.data\)/)
  const docs = readFileSync(new URL('../src/ProductEditorial.tsx', import.meta.url), 'utf8')
  assert.match(docs, /form\.set\('is_primary', isPrimary \? '1' : '0'\)/)
  const stages = readFileSync(new URL('../src/ProductCreationStages.tsx', import.meta.url), 'utf8')
  assert.match(stages, /<ProductEditorialPanel[^>]+mode="documents"/)
  assert.match(stages, /stage === 3 && <ProductReviewActions/)
})
