// Answers without a language model: quotes the clause, never rephrases it.
import { rank } from '../kb/search.js';
import { contentWords } from '../kb/text.js';

const isItem = (line) => /^\((?:\d+|[א-ת])\)/.test(line);

/** Returns the part of the clause that best matches the question. */
export function extract(chunk, question, { caseScope }) {
  const lines = caseScope
    ? chunk.text.replace(/^תיקון לסעיף \S+ בחוזה:\s*/, '').split(/(?<=\.)\s+/)
    : chunk.text.split('\n');
  const intro = isItem(lines[0]) || caseScope ? [] : [lines[0]];
  const options = intro.length ? lines.slice(1) : lines;
  if (options.length <= 1) return lines.join(' ');

  const words = contentWords(question, { caseScope });
  const scored = rank(options.map((text) => ({ title: '', text })), words, 0);
  const best = Math.max(...scored.map((s) => s.coverage));
  const chosen = scored.filter((s) => s.coverage === best).map((s) => s.chunk.text);
  return [...intro, ...options.filter((line) => chosen.includes(line))].join(' ');
}

export function localAnswer({ question, governing, caseScope }) {
  const text = extract(governing, question, { caseScope });
  return { found: true, text, citations: [governing.id], engine: 'local' };
}
