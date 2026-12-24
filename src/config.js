import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Optional .env in the project root (see .env.example).
try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch {
  // No .env file: the local answerer is used.
}

export const CASES_DIR = path.join(ROOT, 'data', 'cases');
export const PUBLIC_DIR = path.join(ROOT, 'data', 'public');
export const INDEX_DIR = path.join(ROOT, 'build', 'index');
export const MEETINGS_FILE = process.env.MEETINGS_FILE || path.join(ROOT, 'data', 'meetings.json');
export const PORT = Number(process.env.PORT ?? 3000);
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-6';
