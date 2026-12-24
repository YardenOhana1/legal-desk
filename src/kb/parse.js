// Turns the Markdown sources into chunks, one chunk per section.

function parseFrontMatter(raw, file) {
  const match = raw.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${file}: missing front matter`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    const at = line.indexOf(':');
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return { meta, body: match[2] };
}

function requireFields(meta, fields, file) {
  for (const field of fields) {
    if (!meta[field]) throw new Error(`${file}: missing field "${field}"`);
  }
}

function parseSections(body) {
  const sections = [];
  let page = null;
  let current = null;
  for (const line of body.split('\n')) {
    const pageMark = line.match(/^\[עמוד (\d+)\]\s*$/);
    const heading = line.match(/^## סעיף (\d+[א-ת]?) \| (.+)$/);
    if (pageMark) {
      page = Number(pageMark[1]);
    } else if (heading) {
      current = { page, section: heading[1], title: heading[2].trim(), lines: [] };
      sections.push(current);
    } else if (line.trim() && current) {
      current.lines.push(line.trim());
    }
  }
  return sections.map(({ lines, ...rest }) => ({ ...rest, text: lines.join('\n') }));
}

export function parseCaseDocument(raw, file) {
  const { meta, body } = parseFrontMatter(raw, file);
  requireFields(meta, ['case_id', 'doc_id', 'doc_name', 'doc_type', 'version', 'signed'], file);
  if (!['true', 'false'].includes(meta.signed)) throw new Error(`${file}: "signed" must be true or false`);

  return parseSections(body).map((section) => {
    if (section.page === null) throw new Error(`${file}: section ${section.section} has no page`);
    const amended = section.text.match(/תיקון לסעיף (\d+[א-ת]?)/);
    return {
      id: `${meta.doc_id}#${section.section}`,
      case_id: meta.case_id,
      doc_id: meta.doc_id,
      doc_name: meta.doc_name,
      doc_type: meta.doc_type,
      version: meta.version,
      signed: meta.signed === 'true',
      ...section,
      // Precedence comes from the wording of the clause, never from dates or versions.
      amends: meta.amends && amended ? `${meta.amends}#${amended[1]}` : null,
      prevails: /הוראה זו גוברת/.test(section.text),
      defines: [...section.text.matchAll(/\(להלן: ([^)]+)\)/g)].map((m) => m[1]),
    };
  });
}

export function parsePublicSource(raw, file) {
  const { meta, body } = parseFrontMatter(raw, file);
  requireFields(meta, ['source_id', 'title', 'publisher', 'url', 'official_url', 'retrieved_at'], file);
  return parseSections(body).map(({ page, ...section }) => ({
    id: `${meta.source_id}#${section.section}`,
    source_id: meta.source_id,
    source_title: meta.title,
    publisher: meta.publisher,
    url: `${meta.url}#${encodeURIComponent(`סעיף_${section.section}`)}`,
    official_url: meta.official_url,
    retrieved_at: meta.retrieved_at,
    ...section,
    defines: [...section.text.matchAll(/”([^“]+)“\s*–/g)].map((m) => m[1]),
  }));
}
