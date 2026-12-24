import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitQuestion } from '../src/answer/split.js';
import { findProblem } from '../src/answer/verify.js';
import { createAssistant } from '../src/ask.js';
import { buildIndex } from '../src/kb/index-store.js';

const [casesIndex, publicIndex] = buildIndex();
const COMBINED = 'מה תקופת ההודעה המוקדמת לפי ההסכם בתיק, ומתי הפגישה הבאה עם הלקוח?';
const NOTICE = 'מה תקופת ההודעה המוקדמת?';
const meetings = { getNextMeeting: async (case_id) => ({ status: 'no_meeting', case_id }) };
const create = (options) => createAssistant({ casesIndex, publicIndex, meetings, model: null, ...options });

const VALID = 'תקופת ההודעה המוקדמת היא 45 ימים.';
const says = (answer) => ({ write: async () => answer });

test('combined questions are split, in either order', () => {
  assert.deepEqual(splitQuestion(COMBINED), { documents: ['מה תקופת ההודעה המוקדמת לפי ההסכם בתיק'], meeting: true });
  const reversed = splitQuestion('מתי הפגישה הבאה ומה תקופת ההודעה המוקדמת?');
  assert.equal(reversed.meeting, true);
  assert.equal(reversed.documents.length, 1);
  assert.deepEqual(splitQuestion('מתי ניפגש?'), { documents: [], meeting: true });
  assert.equal(splitQuestion(NOTICE).meeting, false);
});

test('a direct quote contains only the matching item of a list', async () => {
  const { parts } = await create().askPublic('כמה הודעה מוקדמת לפיטורים מגיעה לעובד במשכורת לאחר שנת עבודתו הראשונה?');
  assert.match(parts[0].text, /חודש ימים/);
  assert.doesNotMatch(parts[0].text, /6 ימים/);
});

test('the client is identified from the parties clause', async () => {
  const { parts } = await create().askCase('A-101', 'מי הלקוח?');
  assert.equal(parts[0].sources[0].id, 'A-101-contract#1');
  assert.match(parts[0].text, /אורן/);
});

test('R9: a grounded wording is accepted, and the server sets the citation', async () => {
  const { parts } = await create({ model: says(VALID) }).askCase('A-101', NOTICE);
  assert.equal(parts[0].engine, 'model');
  assert.equal(parts[0].text, VALID);
  assert.deepEqual(parts[0].sources.map((s) => s.id), ['A-101-addendum#2']);
});

for (const [name, answer] of Object.entries({
  'yes, as the real model once answered': 'כן',
  'yes with a sentence': 'כן, תקופת ההודעה המוקדמת היא 45 ימים.',
  'number of another case': 'תקופת ההודעה המוקדמת היא 90 ימים.',
  'number of the old contract': 'תקופת ההודעה המוקדמת היא 30 ימים ולא 45 ימים.',
  'missing number': 'תקופת ההודעה המוקדמת קבועה בנספח.',
  'reversed meaning': 'תקופת ההודעה המוקדמת אינה 45 ימים.',
  'invented content': 'ההודעה המוקדמת היא 45 ימים ותימסר בדואר רשום למשרד הראשי בירושלים.',
  'empty': '',
})) {
  test(`R9: rejected wording – ${name}`, async () => {
    const { parts } = await create({ model: says(answer) }).askCase('A-101', 'האם תקופת ההודעה המוקדמת היא 90 ימים?');
    assert.equal(parts[0].engine, 'quote');
    assert.match(parts[0].note, /נפסל/);
    assert.match(parts[0].text, /45/);
  });
}

test('R9: dropping a qualifier is rejected', () => {
  const text = 'הנפגע זכאי לפיצויים, אלא אם ויתר עליהם.';
  assert.equal(findProblem({ answer: 'הנפגע זכאי לפיצויים.', question: 'פיצויים', clause: { text, title: '' }, quote: text }), 'הושמט סייג');
});

test('R5, R2: the model gets one clause of the selected case, and no meeting data', async () => {
  let sent;
  const withMeeting = { getNextMeeting: async (case_id) => ({ status: 'scheduled', case_id, starts_at: '2030-05-12T10:00:00+03:00' }) };
  const model = { write: async (input) => { sent = input; return VALID; } };
  const { trace } = await create({ meetings: withMeeting, model }).askCase('A-101', COMBINED);
  assert.equal(sent.clause, 'תקופת ההודעה המוקדמת תהיה 45 ימים. במקרה של סתירה, הוראה זו גוברת.'.split(' במקרה')[0]);
  assert.doesNotMatch(JSON.stringify(sent), /2030|B-202|90|30 ימים|60/);
  assert.deepEqual(trace.retrieval[0].sent_to_model, ['A-101-addendum#2']);
});

test('R8: the model is not called when nothing was retrieved', async () => {
  const model = { write: async () => assert.fail('must not be called') };
  const { parts } = await create({ model }).askCase('A-101', 'מה תנאי התשלום לפי ההסכם?');
  assert.equal(parts[0].status, 'not_found');
});

test('R12: each source fails on its own', async () => {
  const broken = { getNextMeeting: async () => { throw new Error('down'); } };
  const noMcp = await create({ meetings: broken }).askCase('A-101', COMBINED);
  assert.deepEqual(noMcp.parts.map((p) => p.status), ['answered', 'unavailable']);
  const noModel = await create({ model: { write: async () => { throw new Error('down'); } } }).askCase('A-101', COMBINED);
  assert.deepEqual(noModel.parts.map((p) => p.status), ['answered', 'no_meeting']);
});
