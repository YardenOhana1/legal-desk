// Installs the optional local language model: the runtime library and one model file (1.1 GB).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MODEL_FILE, ROOT } from '../src/config.js';

const LIBRARY = 'node-llama-cpp@3.22.5';
const REVISION = '34cd052348a4ca310ee4b5011ca73468cc60792a';
const URL = `https://huggingface.co/dicta-il/DictaLM-3.0-1.7B-Thinking-GGUF/resolve/${REVISION}/${path.basename(MODEL_FILE)}`;
const SHA256 = 'a92a6b58ea48a3ea1b6099bda070bb0dab440b17e2afc527874827be96d28c94';

console.log(`Installing ${LIBRARY}...`);
// --no-save keeps the base installation light for whoever does not want the model.
execFileSync('npm', ['install', '--no-save', '--no-audit', '--no-fund', LIBRARY], {
  cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32',
});

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const block of fs.createReadStream(file)) hash.update(block);
  return hash.digest('hex');
}

if (fs.existsSync(MODEL_FILE) && (await sha256(MODEL_FILE)) === SHA256) {
  console.log('The model file is already in place.');
} else {
  console.log('Downloading the model (1.1 GB)...');
  fs.mkdirSync(path.dirname(MODEL_FILE), { recursive: true });
  const partial = `${MODEL_FILE}.part`;
  const response = await fetch(URL);
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length'));
  let done = 0;
  let shown = 0;
  const progress = new Transform({
    transform(block, _encoding, next) {
      done += block.length;
      const percent = Math.floor((done / total) * 100);
      if (percent >= shown + 10) console.log(`${(shown = percent)}%`);
      next(null, block);
    },
  });
  await pipeline(Readable.fromWeb(response.body), progress, fs.createWriteStream(partial));
  if ((await sha256(partial)) !== SHA256) {
    fs.rmSync(partial);
    throw new Error('The downloaded file is damaged. Run the command again.');
  }
  fs.renameSync(partial, MODEL_FILE);
}
console.log('Ready. Run: npm start');
