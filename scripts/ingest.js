import { buildIndex, indexIsCurrent } from '../src/kb/index-store.js';

if (process.argv.includes('--if-needed') && indexIsCurrent()) {
  console.log('Index is up to date.');
} else {
  for (const { collection, chunks, fingerprint } of buildIndex()) {
    console.log(`${collection}: ${chunks.length} chunks, fingerprint ${fingerprint}`);
  }
}
