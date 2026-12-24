const normalize = (text) => text.replace(/["״”“'׳]/g, '"').replace(/\s+/g, ' ').trim();
const numbers = (text) => text.match(/\d+/g) ?? [];

/** Returns null when the model output is fully grounded, otherwise the reason it is rejected. */
export function findProblem(output, passages, governingId) {
  if (!output.found) return null;
  if (!output.citation_ids.length) return 'אין הפניה';

  const cited = [];
  for (const id of output.citation_ids) {
    const chunk = passages.find((p) => p.id === id);
    if (!chunk) return 'הפניה לקטע שלא נמסר';
    cited.push(chunk);
  }
  if (governingId && !output.citation_ids.includes(governingId)) return 'אין הפניה לסעיף התקף';

  const quote = normalize(output.quote);
  const quotable = governingId ? cited.filter((c) => c.id === governingId) : cited;
  if (!quote || !quotable.some((c) => normalize(c.text).includes(quote))) return 'הציטוט לא מופיע במקור';

  const known = new Set(
    cited.flatMap((c) => numbers(`${c.text} ${c.title} ${c.section} ${c.page ?? ''} ${c.source_title ?? ''}`)),
  );
  if (numbers(output.answer).some((n) => !known.has(n))) return 'מספר שאינו מופיע במקור';
  return null;
}
