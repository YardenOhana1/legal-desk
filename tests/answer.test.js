import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitQuestion } from '../src/answer/split.js';
import { createAssistant } from '../src/ask.js';
import { buildIndex } from '../src/kb/index-store.js';

const [casesIndex, publicIndex] = buildIndex();
const COMBINED = 'מה תקופת ההודעה המוקדמת לפי ההסכם בתיק, ומתי הפגישה הבאה עם הלקוח?';
const NOTICE = 'מה תקופת ההודעה המוקדמת?';
const meetings = { getNextMeeting: async (case_id) => ({ status: 'no_meeting', case_id }) };
const create = (options) => createAssistant({ casesIndex, publicIndex, meetings, model: null, ...options });

const VALID = {
  found: true, answer: 'תקופת ההודעה המוקדמת היא 45 ימים.', citation_ids: ['A-101-addendum#2'],
  quote: 'תקופת ההודעה המוקדמת תהיה 45 ימים',
};

test('combined questions are split, in either order', () => {
  assert.deepEqual(splitQuestion(COMBINED), { documents: ['מה תקופת ההודעה המוקדמת לפי ההסכם בתיק'], meeting: true });
  const reversed = splitQuestion('מתי הפגישה הבאה ומה תקופת ההודעה המוקדמת?');
  assert.equal(reversed.meeting, true);
  assert.equal(reversed.documents.length, 1);
  assert.deepEqual(splitQuestion('מתי ניפגש?'), { documents: [], meeting: true });
  assert.equal(splitQuestion(NOTICE).meeting, false);
});

test('the local answer quotes only the matching item of a list', async () => {
  const { parts } = await create().askPublic('כמה הודעה מוקדמת לפיטורים מגיעה לעובד במשכורת לאחר שנת עבודתו הראשונה?');
  assert.match(parts[0].text, /חודש ימים/);
  assert.doesNotMatch(parts[0].text, /6 ימים/);
});

test('the client is identified from the parties clause', async () => {
  const { parts } = await create().askCase('A-101', 'מי הלקוח?');
  assert.equal(parts[0].sources[0].id, 'A-101-contract#1');
  assert.match(parts[0].text, /אורן/);
});

test('R9: a grounded model answer is accepted', async () => {
  const { parts } = await create({ model: async () => VALID }).askCase('A-101', NOTICE);
  assert.equal(parts[0].engine, 'claude');
  assert.equal(parts[0].text, VALID.answer);
});

for (const [name, change] of Object.entries({
  'invented citation': { citation_ids: ['A-101-contract#9'] },
  'no citation': { citation_ids: [] },
  'draft cited instead of the binding clause': { citation_ids: ['A-101-draft#4'], quote: 'תקופת ההודעה המוקדמת היא 60 ימים.' },
  'invented quote': { quote: 'ההודעה תימסר בדואר' },
  'number that is not in the source': { answer: 'תקופת ההודעה היא 90 ימים.' },
})) {
  test(`R9: rejected model answer – ${name}`, async () => {
    const { parts } = await create({ model: async () => ({ ...VALID, ...change }) }).askCase('A-101', NOTICE);
    assert.equal(parts[0].engine, 'local');
    assert.match(parts[0].note, /נפסלה/);
    assert.match(parts[0].text, /45/);
  });
}

test('R5, R2: the model gets only passages of the case, and no meeting data', async () => {
  let sent;
  const withMeeting = { getNextMeeting: async (case_id) => ({ status: 'scheduled', case_id, starts_at: '2030-05-12T10:00:00+03:00' }) };
  const { trace } = await create({ meetings: withMeeting, model: async (input) => { sent = input; return VALID; } }).askCase('A-101', COMBINED);
  assert.ok(sent.passages.length);
  assert.ok(sent.passages.every((p) => p.case_id === 'A-101'));
  assert.doesNotMatch(JSON.stringify(sent), /2030|B-202/);
  assert.deepEqual(trace.retrieval[0].passages.map((p) => p.id), sent.passages.map((p) => p.id));
});

test('R8: the model is not called when nothing was retrieved', async () => {
  const model = async () => assert.fail('must not be called');
  const { parts } = await create({ model }).askCase('A-101', 'מה תנאי התשלום לפי ההסכם?');
  assert.equal(parts[0].status, 'not_found');
});

test('R12: each source fails on its own', async () => {
  const broken = { getNextMeeting: async () => { throw new Error('down'); } };
  const noMcp = await create({ meetings: broken }).askCase('A-101', COMBINED);
  assert.deepEqual(noMcp.parts.map((p) => p.status), ['answered', 'unavailable']);
  const noModel = await create({ model: async () => { throw new Error('down'); } }).askCase('A-101', COMBINED);
  assert.deepEqual(noModel.parts.map((p) => p.status), ['answered', 'no_meeting']);
});
