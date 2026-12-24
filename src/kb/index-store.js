import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CASES_DIR, INDEX_DIR, PUBLIC_DIR } from '../config.js';
import { parseCaseDocument, parsePublicSource } from './parse.js';

const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

function readMarkdown(dir) {
  return fs
    .readdirSync(dir, { recursive: true })
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => ({ name, raw: fs.readFileSync(path.join(dir, name), 'utf8') }));
}

const COLLECTIONS = {
  cases: { dir: CASES_DIR, parse: parseCaseDocument },
  public: { dir: PUBLIC_DIR, parse: parsePublicSource },
};

const indexFile = (name) => path.join(INDEX_DIR, `${name}.json`);

function buildCollection(name) {
  const { dir, parse } = COLLECTIONS[name];
  const files = readMarkdown(dir);
  const chunks = files.flatMap((file) => parse(file.raw, file.name));
  const ids = new Set(chunks.map((chunk) => chunk.id));
  if (ids.size !== chunks.length) throw new Error(`${name}: duplicate chunk id`);
  return {
    collection: name,
    built_at: new Date().toISOString(),
    sources_hash: sha(JSON.stringify(files)),
    fingerprint: sha(JSON.stringify(chunks)),
    chunks,
  };
}

export function buildIndex() {
  fs.mkdirSync(INDEX_DIR, { recursive: true });
  return Object.keys(COLLECTIONS).map((name) => {
    const index = buildCollection(name);
    fs.writeFileSync(indexFile(name), JSON.stringify(index, null, 2));
    return index;
  });
}

export function indexIsCurrent() {
  return Object.entries(COLLECTIONS).every(([name, { dir }]) => {
    if (!fs.existsSync(indexFile(name))) return false;
    const saved = JSON.parse(fs.readFileSync(indexFile(name), 'utf8'));
    return saved.sources_hash === sha(JSON.stringify(readMarkdown(dir)));
  });
}

export function loadIndex(name) {
  if (!fs.existsSync(indexFile(name))) {
    throw new Error('The index does not exist. Run: npm run ingest');
  }
  return JSON.parse(fs.readFileSync(indexFile(name), 'utf8'));
}
