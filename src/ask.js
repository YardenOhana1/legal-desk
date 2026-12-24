import { extract } from './answer/extract.js';
import { splitQuestion } from './answer/split.js';
import { findProblem } from './answer/verify.js';
import { assertIsolation, searchCase, searchPublic } from './kb/search.js';
import { resolveVersions } from './kb/versions.js';

const NOT_FOUND = {
  case: 'לא נמצא מקור לשאלה במסמכי התיק, ולכן אין תשובה.',
  public: 'לא נמצא מידע מספיק במקורות הציבוריים שנאספו, ולכן אין תשובה.',
};

/** The server has already chosen the clause. The model only words it, and its wording is verified. */
async function wordAnswer({ question, clause, caseScope, model }) {
  const quote = extract(clause, question, { caseScope });
  const direct = { text: quote, engine: 'quote' };
  if (!model) return direct;
  try {
    const answer = await model.write({ question, clause: quote });
    const problem = findProblem({ answer, question, clause, quote });
    return problem ? { ...direct, note: `ניסוח המודל נפסל באימות (${problem}). מוצג ציטוט ישיר מהמקור.` } : { text: answer, engine: 'model' };
  } catch (error) {
    console.error('Model failed:', error.message);
    return { ...direct, note: 'המודל נכשל. מוצג ציטוט ישיר מהמקור.' };
  }
}

const caseSource = (c) => ({
  kind: 'case', id: c.id, case_id: c.case_id, doc_name: c.doc_name, version: c.version,
  signed: c.signed, page: c.page, section: c.section, title: c.title, text: c.text,
});

const publicSource = (c) => ({
  kind: 'public', id: c.id, doc_name: c.source_title, publisher: c.publisher, section: c.section, title: c.title,
  text: c.text, url: c.url, official_url: c.official_url, retrieved_at: c.retrieved_at,
});

async function answerDocuments({ index, caseId, question, model }) {
  const { hits, searched, excluded } = searchCase(index, caseId, question);
  const trace = { question, filter: `case_id = ${caseId}`, searched, excluded, passages: [], sent_to_model: [] };
  if (!hits.length) {
    return { part: { kind: 'documents', question, status: 'not_found', text: NOT_FOUND.case, sources: [] }, trace };
  }

  const versions = resolveVersions(hits);
  const passages = hits.map(({ chunk }) => ({ ...chunk, status: versions.roles.get(chunk.id) }));
  assertIsolation(passages, caseId); // last gate before the model: covers every retrieved clause
  trace.passages = hits.map((hit, i) => ({ ...passages[i], score: Number(hit.score.toFixed(2)), linked: !!hit.linked }));

  if (versions.status !== 'resolved') {
    const conflict = versions.status === 'conflict';
    const sources = conflict ? versions.conflicting : hits.map((hit) => hit.chunk);
    const text = conflict
      ? 'יש סתירה בין מסמכים חתומים, ואף אחד מהם אינו קובע במפורש שהוא גובר. נדרשת בדיקה של עורך הדין.'
      : 'נמצא אזכור רק במסמך לא חתום, ולכן אין מקור למה שמחייב.';
    return { part: { kind: 'documents', question, status: versions.status, text, sources: sources.map(caseSource) }, trace };
  }

  const clause = versions.governing;
  if (model) trace.sent_to_model = [clause.id];
  const answer = await wordAnswer({ question, clause, caseScope: true, model });
  const superseded = passages.filter((p) => p.status === 'superseded');
  return {
    part: {
      kind: 'documents', question, status: 'answered', text: answer.text, engine: answer.engine, note: answer.note,
      sources: [caseSource(clause)],
      reason: superseded.length
        ? `${clause.doc_name} גובר על ${superseded[0].doc_name}, סעיף ${superseded[0].section}, כי הוא חתום וקובע זאת במפורש.`
        : null,
      // Same topic in other versions: the overridden clause and unsigned drafts of the same section.
      comparison: passages
        .filter((p) => p.status === 'superseded' || (p.status === 'unsigned' && superseded.some((s) => s.section === p.section)))
        .map((p) => ({ ...caseSource(p), status: p.status })),
    },
    trace,
  };
}

async function answerPublic({ index, question, model }) {
  const { hits, searched, excluded } = searchPublic(index, question);
  const trace = {
    question, filter: 'collection = public', searched, excluded, sent_to_model: [],
    passages: hits.map((hit) => ({ ...hit.chunk, score: Number(hit.score.toFixed(2)) })),
  };
  if (!hits.length) {
    return { part: { kind: 'public', question, status: 'not_found', text: NOT_FOUND.public, sources: [] }, trace };
  }

  const clause = hits[0].chunk;
  if (model) trace.sent_to_model = [clause.id];
  const answer = await wordAnswer({ question, clause, caseScope: false, model });
  return {
    part: {
      kind: 'public', question, status: 'answered', text: answer.text, engine: answer.engine, note: answer.note,
      sources: [publicSource(clause)],
    },
    trace,
  };
}

function formatMeeting(startsAt) {
  const [, year, month, day, time] = startsAt.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d)/);
  return `${day}.${month}.${year}, ${time}`;
}

async function answerMeeting(meetings, caseId) {
  const base = { kind: 'meeting', sources: [{ kind: 'mcp', tool: 'get_next_meeting', case_id: caseId }] };
  const started = Date.now();
  try {
    const result = await meetings.getNextMeeting(caseId);
    const trace = { tool: 'get_next_meeting', arguments: { case_id: caseId }, result, called_at: new Date(started).toISOString() };
    const text = {
      scheduled: () => `הפגישה הבאה: ${formatMeeting(result.starts_at)} (שעון ישראל).`,
      no_meeting: () => 'אין פגישה מתוכננת לתיק הזה במערכת התיקים.',
      unknown_case: () => 'התיק לא מוכר במערכת התיקים, ולכן לא ידוע אם יש פגישה.',
    }[result.status]();
    return { part: { ...base, status: result.status, text, starts_at: result.starts_at ?? null, timezone: result.timezone ?? null }, trace };
  } catch (error) {
    console.error('MCP call failed:', error.message);
    return {
      part: { ...base, status: 'unavailable', text: 'מערכת התיקים לא זמינה כרגע, ולכן מועד הפגישה לא ידוע.' },
      trace: { tool: 'get_next_meeting', arguments: { case_id: caseId }, error: 'unavailable' },
    };
  }
}

export function createAssistant({ casesIndex, publicIndex, meetings, model = null }) {
  return {
    async askCase(caseId, question) {
      const plan = splitQuestion(question);
      const [documents, meeting] = await Promise.all([
        Promise.all(plan.documents.map((q) => answerDocuments({ index: casesIndex, caseId, question: q, model }))),
        plan.meeting ? answerMeeting(meetings, caseId) : null,
      ]);
      const others = [...new Set(casesIndex.chunks.map((c) => c.case_id))].filter(
        (id) => id !== caseId && question.toUpperCase().includes(id),
      );
      return {
        scope: 'case', case_id: caseId, question,
        parts: [...documents.map((d) => d.part), ...(meeting ? [meeting.part] : [])],
        notices: others.map((id) => `השאלה מזכירה את תיק ${id}. החיפוש נעשה רק בתיק ${caseId}.`),
        trace: { retrieval: documents.map((d) => d.trace), mcp: meeting?.trace ?? null },
      };
    },
    async askPublic(question) {
      const { part, trace } = await answerPublic({ index: publicIndex, question, model });
      return {
        scope: 'public', question, parts: [part],
        notices: ['מידע ציבורי כללי. הוא לא קובע מה כתוב בחוזה של תיק.'],
        trace: { retrieval: [trace], mcp: null },
      };
    },
  };
}
