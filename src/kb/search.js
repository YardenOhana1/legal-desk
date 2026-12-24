import { contentWords, tokenize, variants } from './text.js';

const K1 = 1.2;
const B = 0.5;
const TITLE_WEIGHT = 2;
const DEFINITION_BOOST = 2;
export const MIN_COVERAGE = 0.5;

const matches = (queryVariants, docVariants) => queryVariants.some((v) => docVariants.has(v));

function toEntry(chunk) {
  const words = [...Array(TITLE_WEIGHT).fill(chunk.title).flatMap(tokenize), ...tokenize(chunk.text)];
  return { chunk, words: words.map((word) => new Set(variants(word))) };
}

export function rank(chunks, words, minCoverage = MIN_COVERAGE) {
  if (!chunks.length || !words.length) return [];
  const entries = chunks.map(toEntry);
  const avgLength = entries.reduce((sum, e) => sum + e.words.length, 0) / entries.length;

  const terms = words.map((word) => {
    const v = variants(word);
    const df = entries.filter((e) => e.words.some((d) => matches(v, d))).length;
    return { v, idf: Math.log(1 + (entries.length - df + 0.5) / (df + 0.5)) };
  });
  const totalIdf = terms.reduce((sum, t) => sum + t.idf, 0);

  return entries
    .map(({ chunk, words: docWords }) => {
      let score = 0;
      let covered = 0;
      for (const term of terms) {
        const tf = docWords.filter((d) => matches(term.v, d)).length;
        if (!tf) continue;
        covered += term.idf;
        const norm = K1 * (1 - B + (B * docWords.length) / avgLength);
        score += (term.idf * tf * (K1 + 1)) / (tf + norm);
      }
      const definesTopic = chunk.defines?.some((phrase) =>
        tokenize(phrase).every((p) => terms.some((t) => matches(t.v, new Set(variants(p))))),
      );
      if (definesTopic) score *= DEFINITION_BOOST;
      return { chunk, score, coverage: covered / totalIdf };
    })
    .filter((hit) => hit.coverage >= minCoverage)
    .sort((a, b) => b.score - a.score);
}

/**
 * Case search. The filter runs first: chunks of other cases are never scored
 * and do not even influence the word statistics.
 */
export function searchCase(index, caseId, question, limit = 4) {
  const inCase = index.chunks.filter((chunk) => chunk.case_id === caseId);
  const hits = rank(inCase, contentWords(question, { caseScope: true })).slice(0, limit);

  // A clause and its amendment are always retrieved together.
  const picked = new Map(hits.map((hit) => [hit.chunk.id, hit]));
  for (const { chunk } of hits) {
    for (const other of inCase) {
      const linked = other.id === chunk.amends || other.amends === chunk.id;
      if (linked && !picked.has(other.id)) picked.set(other.id, { chunk: other, score: 0, coverage: 0, linked: true });
    }
  }
  return {
    hits: [...picked.values()],
    searched: inCase.length,
    excluded: index.chunks.length - inCase.length,
  };
}

export function searchPublic(index, question, limit = 3) {
  const hits = rank(index.chunks, contentWords(question)).slice(0, limit);
  return { hits, searched: index.chunks.length, excluded: 0 };
}

export function assertIsolation(chunks, caseId) {
  const foreign = chunks.find((chunk) => chunk.case_id !== caseId);
  if (foreign) throw new Error(`Isolation violation: ${foreign.id} is not part of case ${caseId}`);
}
