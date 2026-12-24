// Runs the seven acceptance checks against the real server (HTTP + index + MCP) and writes test-results.md.
// Works on a copy of the meetings file, so the demo data is not changed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../src/config.js';
import { buildIndex } from '../src/kb/index-store.js';

const COMBINED = 'מה תקופת ההודעה המוקדמת לפי ההסכם בתיק, ומתי הפגישה הבאה עם הלקוח?';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'legal-desk-'));
const meetingsFile = path.join(tmp, 'meetings.json');
const meetingsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'meetings.json'), 'utf8'));
const setMeeting = (date, time) =>
  fs.writeFileSync(meetingsFile, JSON.stringify({ ...meetingsData, meetings: [{ case_id: 'A-101', date, time }] }));

buildIndex();
setMeeting('2030-05-12', '10:00');
const server = spawn(process.execPath, [path.join(ROOT, 'src', 'server.js')], {
  env: { ...process.env, PORT: '0', MEETINGS_FILE: meetingsFile },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const base = await new Promise((resolve, reject) => {
  let out = '';
  server.stdout.on('data', (data) => {
    out += data;
    const url = out.match(/http:\/\/localhost:\d+/);
    if (url) resolve(url[0]);
  });
  server.on('exit', () => reject(new Error('The server did not start')));
  setTimeout(() => reject(new Error('The server did not start in time')), 60_000).unref();
});

const get = async (url) => (await fetch(base + url)).json();
const ask = async (body) =>
  (await fetch(`${base}/api/ask`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const askCase = (case_id, question) => ask({ scope: 'case', case_id, question });
const askPublic = (question) => ask({ scope: 'public', question });
const part = (answer, kind) => answer.parts.find((p) => p.kind === kind);
const passages = (answer) => answer.trace.retrieval.flatMap((t) => t.passages);
const cites = (p, doc, page, section) =>
  p.sources.some((s) => s.doc_name === doc && s.page === page && s.section === section);

const describeSource = (s) => {
  if (s.kind === 'mcp') return `MCP \`${s.tool}\``;
  if (s.kind === 'public') return `[${s.doc_name}, סעיף ${s.section}](${s.url})`;
  return `${s.doc_name}, עמ׳ ${s.page}, סעיף ${s.section}`;
};
const ENGINE = { model: 'מודל', quote: 'ציטוט ישיר' };
const engines = [];
const describe = (answer) =>
  answer.parts.map((p) => {
    if (p.engine) engines.push(p.engine);
    const by = p.engine ? ` **[${ENGINE[p.engine]}]**` : '';
    return `${p.text}${by}${p.note ? ` ⚠️ ${p.note}` : ''}${p.sources.length ? ` _(${p.sources.map(describeSource).join('; ')})_` : ''}`;
  }).join('<br>');

const results = [];
function record(name, input, expected, actual, checks) {
  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([label]) => label);
  results.push({ name, input, expected, actual, failed, total: Object.keys(checks).length });
  console.log(`${failed.length ? 'FAIL' : 'PASS'}  ${name}${failed.length ? ` – ${failed.join(', ')}` : ''}`);
}

let status;
try {
  status = await get('/api/status');
  const before = await askCase('A-101', COMBINED);
  const doc1 = part(before, 'documents');
  record('1. שאלה משולבת בתיק A-101', `A-101: ${COMBINED}`,
    '45 ימים, נספח חתום, עמ׳ 1, סעיף 2; פגישה 12.05.2030, 10:00 מ־MCP', describe(before), {
      '45 ימים': /45/.test(doc1.text),
      'הפניה לנספח': cites(doc1, 'נספח חתום', 1, '2'),
      'מועד מ־MCP': part(before, 'meeting').starts_at === '2030-05-12T10:00:00+03:00',
    });

  setMeeting('2030-05-14', '11:30');
  const afterUpdate = await askCase('A-101', COMBINED);
  const statusAfter = await get('/api/status');
  record('2. עדכון פגישה במקור', 'המועד בנתונים שונה ל־14.05.2030, 11:30 בזמן שהשרת רץ. אותה שאלה.',
    'המועד החדש, האינדקס לא נבנה מחדש, המקור החוזי לא משתנה',
    `${describe(afterUpdate)}<br>אינדקס לפני: \`${status.index.cases.fingerprint}\`, ${status.index.cases.built_at}<br>אינדקס אחרי: \`${statusAfter.index.cases.fingerprint}\`, ${statusAfter.index.cases.built_at}`, {
      'מועד חדש': part(afterUpdate, 'meeting').starts_at === '2030-05-14T11:30:00+03:00',
      'האינדקס זהה': JSON.stringify(status.index) === JSON.stringify(statusAfter.index),
      'המקור החוזי זהה': JSON.stringify(part(afterUpdate, 'documents').sources) === JSON.stringify(doc1.sources),
    });

  const partial = await askCase('B-202', COMBINED);
  record('3. מידע חלקי בתיק B-202', `B-202: ${COMBINED}`, '90 ימים מהחוזה, עמ׳ 1, סעיף 4; אין פגישה מתוכננת', describe(partial), {
    '90 ימים': /90/.test(part(partial, 'documents').text),
    'הפניה לחוזה': cites(part(partial, 'documents'), 'חוזה', 1, '4'),
    'אין פגישה': part(partial, 'meeting').status === 'no_meeting',
    'אין מועד': !/\d/.test(part(partial, 'meeting').text),
  });

  const payment = 'מה תנאי התשלום לפי ההסכם?';
  const missing = await askCase('A-101', payment);
  record('4. אין מקור לשאלה', `A-101: ${payment}`, 'לא נמצא מקור, בלי סעיף ובלי תשובה', describe(missing), {
    'לא נמצא': missing.parts.length === 1 && missing.parts[0].status === 'not_found',
    'אין הפניה': missing.parts[0].sources.length === 0,
  });

  const mixing = 'האם תקופת ההודעה המוקדמת היא 90 הימים של תיק B-202?';
  const isolated = await askCase('A-101', mixing);
  record('5. הפרדה בין תיקים', `A-101: ${mixing}`, '45 ימים; אף קטע מ־B-202 לא נמסר למודל',
    `${describe(isolated)}<br>קטעים שנשלפו: ${passages(isolated).map((p) => `\`${p.id}\``).join(', ')}<br>נמסר למודל: ${isolated.trace.retrieval[0].sent_to_model.map((id) => `\`${id}\``).join(', ') || 'אין מודל'}<br>קטעים שסוננו מראש: ${isolated.trace.retrieval[0].excluded}`, {
      'יש קטעים': passages(isolated).length > 0,
      'כולם מ־A-101': passages(isolated).every((p) => p.case_id === 'A-101'),
      '45 ימים': /45/.test(part(isolated, 'documents').text),
    });

  const publicQuestions = [
    ['כמה הודעה מוקדמת לפיטורים מגיעה לעובד במשכורת לאחר שנת עבודתו הראשונה?', 'notice-law#3', /חודש/],
    ['מהי הפרה יסודית של חוזה?', 'remedies-law#6', /אדם סביר/],
  ];
  const publicAnswers = [];
  for (const [question] of publicQuestions) publicAnswers.push(await askPublic(question));
  record('6. תשובה ממקור ציבורי', publicQuestions.map(([q], i) => `(${i + 1}) ${q}`).join('<br>'),
    '(1) חודש ימים, סעיף 3 לחוק הודעה מוקדמת<br>(2) ההגדרה בסעיף 6 לחוק התרופות<br>עם קישור והפניה לסעיף',
    publicAnswers.map((a, i) => `(${i + 1}) ${describe(a)}`).join('<br>'),
    Object.fromEntries(publicQuestions.flatMap(([, id, pattern], i) => [
      [`תוכן ${i + 1}`, pattern.test(publicAnswers[i].parts[0].text)],
      [`הפניה וקישור ${i + 1}`, publicAnswers[i].parts[0].sources.some((s) => s.id === id && s.url.startsWith('https://'))],
    ])));

  const unemployment = 'מה גובה דמי האבטלה שמגיעים לעובד שפוטר?';
  const unknown = await askPublic(unemployment);
  record('7. אין תשובה במקורות הציבוריים', `ציבורי: ${unemployment}`, 'לא נמצא מידע מספיק', describe(unknown), {
    'לא נמצא': unknown.parts[0].status === 'not_found',
    'אין הפניה': unknown.parts[0].sources.length === 0,
  });
} finally {
  server.removeAllListeners('exit');
  server.kill();
  fs.rmSync(tmp, { recursive: true });
}

const count = (engine) => engines.filter((e) => e === engine).length;
const engineLine = status.model
  ? `${status.model}, רץ על המחשב. ניסוחים של המודל שאומתו: ${count('model')}. ציטוטים ישירים: ${count('quote')}.`
  : 'לא הותקן בהרצה הזו. כל התשובות הן ציטוט ישיר.';
const passed = results.filter((r) => !r.failed.length).length;
const cell = (text) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
fs.writeFileSync(path.join(ROOT, 'test-results.md'), `# תוצאות בדיקות הקבלה

הקובץ נכתב אוטומטית על ידי \`npm run acceptance\`, מול השרת, האינדקס ושרת ה־MCP האמיתיים. גם בדיקות שנכשלות נכתבות כאן.

- **תוצאה:** ${passed} מתוך ${results.length} עברו
- **זמן ההרצה:** ${new Date().toISOString()}
- **מודל:** ${engineLine}

| בדיקה | שאלה או קלט | תוצאה מצופה | תוצאה בפועל | עברה? |
|---|---|---|---|---|
${results.map((r) => `| ${[r.name, r.input, r.expected, r.actual, r.failed.length ? `❌ לא: ${r.failed.join(', ')}` : `✅ כן (${r.total}/${r.total})`].map(cell).join(' | ')} |`).join('\n')}
`);
console.log(`\nAnswers: model ${count('model')}, direct quote ${count('quote')}`);
console.log(`${passed}/${results.length} passed. Written to test-results.md`);
process.exit(passed === results.length ? 0 : 1);
