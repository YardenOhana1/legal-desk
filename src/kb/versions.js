/**
 * Decides which retrieved clause is binding.
 * A clause overrides another only if it is signed AND says so explicitly.
 */
export function resolveVersions(hits) {
  const chunks = hits.map((hit) => hit.chunk);
  const signed = hits.filter((hit) => hit.chunk.signed).sort((a, b) => b.score - a.score);
  if (!signed.length) return { status: 'unsigned_only', governing: null, roles: roles(chunks, null, []) };

  const top = signed[0].chunk;
  const base = top.amends ? chunks.find((c) => c.id === top.amends) ?? top : top;
  const amendments = chunks.filter((c) => c.signed && c.amends === base.id);
  const overriding = amendments.filter((c) => c.prevails);

  if (overriding.length === 1) {
    return { status: 'resolved', governing: overriding[0], roles: roles(chunks, overriding[0], [base]) };
  }
  if (amendments.length) {
    return { status: 'conflict', governing: null, conflicting: [base, ...amendments], roles: roles(chunks, null, []) };
  }
  return { status: 'resolved', governing: top, roles: roles(chunks, top, []) };
}

function roles(chunks, governing, superseded) {
  return new Map(
    chunks.map((chunk) => {
      if (chunk === governing) return [chunk.id, 'governing'];
      if (superseded.includes(chunk)) return [chunk.id, 'superseded'];
      return [chunk.id, chunk.signed ? 'context' : 'unsigned'];
    }),
  );
}
