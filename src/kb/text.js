// Light Hebrew normalisation. A word is represented by a set of variants
// (with and without prefixes/suffixes); two words match if the sets intersect.

const PREFIXES = 'ובהלכמש';
const FINALS = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const MIN_STEM = 3;

const STOPWORDS = new Set(
  ('של על את עם אל או גם כי אם לא כן יש אין זה זו זאת הוא היא הם הן אני אנחנו לי שלי שלנו ' +
    'מה מהו מהי מהם מהן מי מתי כמה האם איזה איזו אילו איך איפה למה ' +
    'לפי בין כל כמו רק עד אבל כבר עכשיו להיות צריך צריכה חייב חייבת אפשר מותר מגיע מגיעה מגיעים מגיעות נא בבקשה תגיד ספר').split(' '),
);

// Words that only say "in the documents of this case" and carry no topic.
const CASE_GENERIC = new Set(
  'תיק תיקים חוזה חוזים הסכם הסכמים מסמך מסמכים סעיף סעיפים כתוב קובע קבוע נקבע תקף התקף'.split(' '),
);

// Everyday wording -> the term contracts use. Applied to case questions only.
const CONTRACT_TERMS = new Map([
  ['מראש', 'מוקדמת'],
  ['להודיע', 'הודעה'],
  ['מודיעים', 'הודעה'],
  ['להתריע', 'הודעה'],
  ['התראה', 'הודעה'],
  ['זמן', 'תקופה'],
]);

const foldFinals = (word) => word.replace(/[ךםןףץ]/g, (c) => FINALS[c]);

export function tokenize(text) {
  return text
    .replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '') // niqqud
    .replace(/\u05BE/g, ' ') // maqaf
    .replace(/["'״׳”“]/g, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
}

function prefixForms(word) {
  const forms = [word];
  let current = word;
  for (let i = 0; i < 3; i++) {
    if (!PREFIXES.includes(current[0]) || current.length - 1 < MIN_STEM) break;
    current = current.slice(1);
    forms.push(current);
  }
  return forms;
}

export function variants(word) {
  const out = new Set();
  for (const form of prefixForms(word)) {
    out.add(foldFinals(form));
    const stem = form.replace(/(ים|ות|יי|ה|ת|י)$/, '');
    if (stem.length >= MIN_STEM) out.add(foldFinals(stem));
  }
  return [...out];
}

const isIn = (word, set) => prefixForms(word).some((form) => set.has(form));

/** Topic words of a question: no stopwords, numbers or case identifiers. */
export function contentWords(question, { caseScope = false } = {}) {
  const text = question.replace(/[A-Za-z]-?\d{3}/g, ' ');
  const words = tokenize(text).map((word) => (caseScope && CONTRACT_TERMS.get(word.replace(/^ה(?=התראה|זמן)/, ''))) || word);
  return [...new Set(words)].filter(
    (word) =>
      word.length > 1 &&
      !/^\p{N}+$/u.test(word) &&
      !isIn(word, STOPWORDS) &&
      !(caseScope && isIn(word, CASE_GENERIC)),
  );
}
