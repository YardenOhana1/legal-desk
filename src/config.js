import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const CASES_DIR = path.join(ROOT, 'data', 'cases');
export const PUBLIC_DIR = path.join(ROOT, 'data', 'public');
export const INDEX_DIR = path.join(ROOT, 'build', 'index');
export const MEETINGS_FILE = process.env.MEETINGS_FILE || path.join(ROOT, 'data', 'meetings.json');
export const PORT = Number(process.env.PORT ?? 3000);

export const MODEL_NAME = 'DictaLM-3.0-1.7B';
export const MODEL_FILE = path.join(ROOT, 'models', 'DictaLM-3.0-1.7B-Thinking-Q4_K_M.gguf');
