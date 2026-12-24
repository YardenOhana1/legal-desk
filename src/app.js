import path from 'node:path';
import express from 'express';
import { claudeEnabled } from './answer/claude.js';
import { CLAUDE_MODEL, ROOT } from './config.js';

const MAX_QUESTION = 500;
const fail = (res, status, code, message) => res.status(status).json({ error: { code, message } });

export function createApp({ assistant, casesIndex, publicIndex }) {
  const caseIds = [...new Set(casesIndex.chunks.map((chunk) => chunk.case_id))].sort();
  const describe = ({ built_at, fingerprint, chunks }) => ({ built_at, fingerprint, chunks: chunks.length });
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.use(express.static(path.join(ROOT, 'public')));

  app.get('/api/cases', (_req, res) => res.json({ cases: caseIds }));

  app.get('/api/status', (_req, res) =>
    res.json({
      model: claudeEnabled() ? CLAUDE_MODEL : null,
      index: { cases: describe(casesIndex), public: describe(publicIndex) },
    }),
  );

  app.post('/api/ask', async (req, res) => {
    const { scope, case_id: caseId, question } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) return fail(res, 400, 'QUESTION_REQUIRED', 'צריך לכתוב שאלה.');
    if (question.length > MAX_QUESTION) return fail(res, 400, 'QUESTION_TOO_LONG', `השאלה ארוכה מ־${MAX_QUESTION} תווים.`);
    if (scope === 'public') return res.json(await assistant.askPublic(question.trim()));
    if (scope !== 'case') return fail(res, 400, 'INVALID_SCOPE', 'צריך לבחור תיק או מידע ציבורי.');
    if (!caseIds.includes(caseId)) return fail(res, 404, 'CASE_NOT_FOUND', 'התיק לא נמצא.');
    return res.json(await assistant.askCase(caseId, question.trim()));
  });

  app.use('/api', (_req, res) => fail(res, 404, 'NOT_FOUND', 'הכתובת לא קיימת.'));
  app.use((error, _req, res, _next) => {
    if (error.status >= 400 && error.status < 500) return fail(res, error.status, 'INVALID_REQUEST', 'הבקשה לא תקינה.');
    console.error(error);
    return fail(res, 500, 'INTERNAL_ERROR', 'אירעה שגיאה בשרת.');
  });
  return app;
}
