import assert from 'node:assert/strict'
import test from 'node:test'
import { documentFileError, documentMaxBytes } from '../src/document-upload.ts'

test('document validation matches the existing default boundary and extensions', () => {
  for (const name of ['paper.pdf', 'paper.DOC', 'paper.docx']) {
    assert.equal(documentFileError({ name, size: documentMaxBytes }, documentMaxBytes), null)
  }
  assert.match(documentFileError({ name: 'paper.pdf', size: documentMaxBytes + 1 }, documentMaxBytes), /20 MB/)
  assert.match(documentFileError({ name: 'image.png', size: 1024 }, documentMaxBytes), /PDF, DOC o DOCX/)
  assert.match(documentFileError({ name: 'paper.pdf.exe', size: 1024 }, documentMaxBytes), /PDF, DOC o DOCX/)
})

test('file names are not length-limited or rewritten by advisory client checks', () => {
  assert.equal(documentFileError({ name: `${'long-name-'.repeat(50)}.pdf`, size: 100 }, documentMaxBytes), null)
})
