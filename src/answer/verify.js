import { contentWords, tokenize, variants } from '../kb/text.js';

const MIN_GROUNDED = 0.8;
const NEGATION = /(^|\s)(לא|אין|אינו|אינה|אינם|אסור|בלי|ללא)(?=\s|[.,;]|$)/;
const QUALIFIERS = ['בתוספת', 'ובלבד', 'אלא אם', 'זולת', 'למעט', 'אולם'];
const DURATION = /\d+(?=\s+(?:ימים|חודשים|שנים|שבועות))/g;
const numbers = (text) => text.match(/\d+/g) ?? [];

/**
 * Checks the model's wording against the clause it was given.
 * `quote` is the part of the clause that answers the question.
 * Returns null when the wording is safe to show, otherwise the reason it is rejected.
 */
export function findProblem({ answer, question, clause, quote }) {
  const text = answer.trim();
  if (tokenize(text).length < 2) return 'תשובה ריקה או קצרה מדי';
  // "Yes"/"no" cannot be checked against a clause, so the answer must state what the clause says.
  if (/^(כן|לא)(?=[\s,.!]|$)/.test(text)) return 'כן או לא במקום תוכן הסעיף';

  const known = new Set(numbers(clause.text));
  if (numbers(text).some((n) => !known.has(n))) return 'מספר שאינו מופיע בסעיף';
  if ((quote.match(DURATION) ?? []).some((n) => !numbers(text).includes(n))) return 'חסר מספר שמופיע בסעיף';
  if (NEGATION.test(text) !== NEGATION.test(quote)) return 'שלילה שונה מהסעיף';
  if (QUALIFIERS.some((q) => quote.includes(q) && !text.includes(q))) return 'הושמט סייג';

  const allowed = new Set(tokenize(`${clause.text} ${clause.title} ${question}`).flatMap(variants));
  const words = contentWords(text);
  const grounded = words.filter((word) => variants(word).some((v) => allowed.has(v)));
  if (grounded.length < words.length * MIN_GROUNDED) return 'מילים שאינן מופיעות בסעיף';
  return null;
}
