import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIndex } from '../src/kb/index-store.js';
import { parseCaseDocument } from '../src/kb/parse.js';
import { assertIsolation, searchCase, searchPublic } from '../src/kb/search.js';
import { resolveVersions } from '../src/kb/versions.js';

const [cases, publicIndex] = buildIndex();
const NOTICE = 'מה תקופת ההודעה המוקדמת?';
const governing = (index, caseId, question) => resolveVersions(searchCase(index, caseId, question).hits);
const edit = (id, change) => ({ ...cases, chunks: cases.chunks.map((c) => (c.id === id ? { ...c, ...change } : c)) });

test('R1: every case chunk carries its full metadata', () => {
  for (const chunk of cases.chunks) {
    for (const field of ['case_id', 'doc_id', 'doc_name', 'doc_type', 'version', 'section', 'text']) assert.ok(chunk[field], field);
    assert.equal(typeof chunk.signed, 'boolean');
    assert.ok(chunk.page >= 1);
  }
});

test('R1: a document without a required field is rejected', () => {
  assert.throws(() => parseCaseDocument('---\ncase_id: X\n---\ntext', 'x.md'), /missing field/);
});

test('R10: the two collections share no chunks', () => {
  assert.ok(publicIndex.chunks.every((c) => c.url.startsWith('https://') && !('case_id' in c)));
});

test('R2: chunks of the other case are never retrieved, even when it is named', () => {
  for (const question of [NOTICE, 'האם תקופת ההודעה המוקדמת היא 90 הימים של תיק B-202?', 'B-202 תקופת הודעה ייעוץ ארגוני']) {
    const { hits, excluded } = searchCase(cases, 'A-101', question);
    assert.ok(hits.every((h) => h.chunk.case_id === 'A-101'));
    assert.equal(excluded, 4);
  }
});

test('R2: the isolation gate throws on a foreign chunk', () => {
  assert.throws(() => assertIsolation(cases.chunks, 'A-101'), /Isolation violation/);
});

test('R3: the signed addendum governs', () => {
  assert.equal(governing(cases, 'A-101', NOTICE).governing.id, 'A-101-addendum#2');
});

test('R3: a newer version number alone does not govern', () => {
  const index = edit('A-101-addendum#2', { prevails: false, version: '99' });
  assert.equal(governing(index, 'A-101', NOTICE).status, 'conflict');
});

test('R3: an unsigned addendum does not govern', () => {
  const index = edit('A-101-addendum#2', { signed: false });
  assert.equal(governing(index, 'A-101', NOTICE).governing.id, 'A-101-contract#4');
});

test('R4: a draft is never a binding source', () => {
  const index = { ...cases, chunks: cases.chunks.filter((c) => c.doc_type === 'draft') };
  assert.equal(governing(index, 'A-101', NOTICE).status, 'unsigned_only');
});

test('R13: everyday wording finds the notice clause', () => {
  for (const q of ['כמה זמן מראש צריך להודיע על סיום?', 'כמה זמן מראש להודיע?', 'כמה ימים מראש צריך להודיע?', 'מה תקופת ההתראה?']) {
    assert.equal(governing(cases, 'A-101', q).governing?.id, 'A-101-addendum#2', q);
  }
});

test('unrelated questions retrieve nothing', () => {
  for (const q of ['מה תנאי התשלום לפי ההסכם?', 'מה הקנס על איחור?', 'תוך כמה זמן צריך לשלם?', 'מה זמן התשלום?', 'שלום']) assert.equal(searchCase(cases, 'A-101', q).hits.length, 0, q);
  for (const q of ['מה גובה דמי האבטלה שמגיעים לעובד שפוטר?', 'כמה ימי חופשה מגיעים לעובד?']) assert.equal(searchPublic(publicIndex, q).hits.length, 0, q);
});

test('public questions reach the right section', () => {
  const top = (q) => searchPublic(publicIndex, q).hits[0].chunk.id;
  assert.equal(top('כמה הודעה מוקדמת לפיטורים מגיעה לעובד במשכורת לאחר שנת עבודתו הראשונה?'), 'notice-law#3');
  assert.equal(top('מהי הפרה יסודית של חוזה?'), 'remedies-law#6');
  assert.equal(top('האם הודעה מוקדמת חייבת להיות בכתב?'), 'notice-law#2');
});
