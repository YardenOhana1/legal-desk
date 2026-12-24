import { contentWords } from '../kb/text.js';

const MEETING = /פגיש|פגישת|ניפגש|נפגש|להיפגש/;
const MEETING_WORDS =
  /פגיש|ניפגש|נפגש|להיפגש|^ו?ה?(מועד|תאריך|שעה|באה|בא|קרובה|קרוב|מתוכננת|מתוכננות|קבועה|נקבעה)$|לקוח/;

/** Splits a combined question into document questions and a meeting question. */
export function splitQuestion(question) {
  const segments = question
    .split(/[?\n]+|[,;]?\s+(?=ו(?:מתי|מהי|מהו|מהם|מה|מי|כמה|האם|איזה|אילו)\s)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const documents = [];
  let meeting = false;
  for (const segment of segments) {
    if (!MEETING.test(segment)) {
      if (contentWords(segment, { caseScope: true }).length) documents.push(segment);
      continue;
    }
    meeting = true;
    // "The notice period and the next meeting" in one clause: keep the document half too.
    const rest = segment.split(/\s+/).filter((w) => !MEETING_WORDS.test(w.replace(/[^\p{L}]/gu, ''))).join(' ');
    if (contentWords(rest, { caseScope: true }).length >= 2) documents.push(rest);
  }
  if (!documents.length && !meeting) documents.push(question);
  return { documents, meeting };
}
