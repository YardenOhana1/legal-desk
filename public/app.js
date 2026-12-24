const COMBINED = 'מה תקופת ההודעה המוקדמת לפי ההסכם בתיק, ומתי הפגישה הבאה עם הלקוח?';
const EXAMPLES = {
  case: [COMBINED, 'מה תנאי התשלום לפי ההסכם?', 'האם תקופת ההודעה המוקדמת היא 90 הימים של תיק B-202?'],
  public: [
    'כמה הודעה מוקדמת לפיטורים מגיעה לעובד במשכורת לאחר שנת עבודתו הראשונה?',
    'מהי הפרה יסודית של חוזה?',
    'מה גובה דמי האבטלה שמגיעים לעובד שפוטר?',
  ],
};
const KIND = { documents: 'ממסמכי התיק', meeting: 'ממערכת התיקים', public: 'ממקור ציבורי' };
const ROLE = { governing: 'תקף', superseded: 'הוחלף', unsigned: 'לא חתום', context: 'הקשר' };
const OK = ['answered', 'scheduled'];

const $ = (id) => document.getElementById(id);

// All text is inserted as text nodes, never as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== ''));
  return node;
}

const reference = (s) => `${s.doc_name}${s.page ? `, עמ׳ ${s.page}` : ''}, סעיף ${s.section}`;

function table(head, rows) {
  return el('div', { className: 'scroll' },
    el('table', {},
      el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, ...rows.map((row) => el('tr', {}, ...row.map((cell) => el('td', {}, cell)))))));
}

function renderSource(source) {
  if (source.kind === 'mcp') {
    return el('div', { className: 'source' }, 'מקור: מערכת התיקים, כלי MCP ', el('code', {}, `${source.tool}("${source.case_id}")`));
  }
  const links = source.kind === 'public'
    ? el('div', {},
        el('a', { href: source.url, target: '_blank', rel: 'noopener' }, 'לסעיף במקור'), ' · ',
        el('a', { href: source.official_url, target: '_blank', rel: 'noopener' }, 'לדף החוק באתר הכנסת'),
        ` · נאסף ב־${source.retrieved_at}`)
    : null;
  return el('div', { className: 'source' }, el('strong', {}, `מקור: ${reference(source)}`), el('blockquote', {}, source.text), links);
}

function renderPart(part) {
  const classes = ['part', OK.includes(part.status) ? '' : 'missing', part.text.length > 120 ? 'long' : ''];
  return el('article', { className: classes.join(' ') },
    el('h2', {}, KIND[part.kind]),
    el('p', { className: 'answer' }, part.text),
    part.engine ? el('p', { className: 'engine' }, part.engine === 'model' ? 'ניסוח: מודל שפה, אומת מול הסעיף' : 'ציטוט ישיר מהסעיף') : null,
    part.note ? el('p', { className: 'note' }, part.note) : null,
    ...part.sources.map(renderSource),
    part.reason ? el('p', { className: 'reason' }, part.reason) : null,
    part.comparison?.length
      ? table(['גרסאות שאינן קובעות', 'סטטוס', 'נוסח'], part.comparison.map((c) => [reference(c), ROLE[c.status], c.text]))
      : null);
}

function renderTrace({ retrieval, mcp }) {
  const blocks = retrieval.flatMap((t) => [
    el('p', {}, `נבדקו ${t.searched} קטעים. ${t.excluded} קטעים מתיקים אחרים סוננו לפני הדירוג. נשלפו ${t.passages.length}, ונמסרו למודל ${t.sent_to_model.length}. `, el('code', {}, t.filter)),
    t.passages.length
      ? table(['תיק / מקור', 'הפניה', 'סטטוס', 'נמסר למודל', 'ציון', 'נוסח'], t.passages.map((p) => [
          p.case_id ?? 'ציבורי',
          reference({ ...p, doc_name: p.doc_name ?? p.source_title }),
          ROLE[p.status] ?? '–',
          t.sent_to_model.includes(p.id) ? 'כן' : 'לא',
          p.linked ? 'צורף כתיקון' : String(p.score),
          p.text.length > 160 ? `${p.text.slice(0, 160)}…` : p.text,
        ]))
      : null,
  ]);
  const call = mcp ? el('p', {}, 'קריאת MCP: ', el('code', {}, JSON.stringify(mcp.result ?? { error: mcp.error }))) : null;
  return el('details', { open: true }, el('summary', {}, 'קטעי השליפה'), ...blocks, call);
}

async function api(path, body) {
  const response = await fetch(path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? 'אירעה שגיאה.');
  return data;
}

const selected = () => document.querySelector('input[name=scope]:checked').value;

function renderExamples() {
  const list = EXAMPLES[selected() === 'public' ? 'public' : 'case'];
  $('examples').replaceChildren(...list.map((text) =>
    el('button', { type: 'button', onclick: () => { $('question').value = text; $('question').focus(); } }, text)));
}

async function showStatus() {
  const { model, index } = await api('/api/status');
  const built = new Date(index.cases.built_at).toLocaleString('he-IL');
  $('status').replaceChildren(
    `${model ? `מודל: ${model}, רץ על המחשב הזה` : 'בלי מודל שפה, תשובות בציטוט ישיר'}. אינדקס התיקים נבנה ב־${built}, חתימה `,
    el('code', {}, index.cases.fingerprint), '.');
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const scope = selected();
  $('submit').disabled = true;
  $('result').replaceChildren(el('p', {}, 'מחפש…'));
  try {
    const answer = await api('/api/ask', {
      question: $('question').value,
      ...(scope === 'public' ? { scope } : { scope: 'case', case_id: scope }),
    });
    $('result').replaceChildren(
      ...answer.notices.map((text) => el('p', { className: 'notice' }, text)),
      ...answer.parts.map(renderPart),
      renderTrace(answer.trace));
    await showStatus();
  } catch (error) {
    const text = error instanceof TypeError ? 'אין חיבור לשרת. בדקו שהוא רץ ונסו שוב.' : error.message;
    $('result').replaceChildren(el('p', { className: 'note' }, text));
  } finally {
    $('submit').disabled = false;
  }
});

try {
  const { cases } = await api('/api/cases');
  const options = [...cases.map((id) => [id, `תיק ${id}`]), ['public', 'מידע ציבורי']];
  $('scopes').append(...options.map(([value, text], i) =>
    el('label', { className: 'scope' }, el('input', { type: 'radio', name: 'scope', value, checked: i === 0, onchange: renderExamples }), ` ${text}`)));
  $('question').value = COMBINED;
  renderExamples();
  await showStatus();
} catch {
  $('result').replaceChildren(el('p', { className: 'note' }, 'אין חיבור לשרת. בדקו שהוא רץ וטענו את הדף מחדש.'));
}
