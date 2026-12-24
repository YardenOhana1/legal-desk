// Checks the request we send and the response handling, against a fake local API. No key or network needed.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';

let received;
let reply;
const api = http.createServer(async (req, res) => {
  let body = '';
  for await (const part of req) body += part;
  received = JSON.parse(body);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    id: 'msg_test', type: 'message', role: 'assistant', model: received.model, stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 }, ...reply,
  }));
});
await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${api.address().port}`;
process.env.ANTHROPIC_API_KEY = 'test-only-not-a-real-key';
const { claudeAnswer } = await import('../src/answer/claude.js');
after(() => {
  api.close();
  api.closeAllConnections();
});

const input = { question: 'שאלה', passages: [{ id: 'A-101-addendum#2', case_id: 'A-101', text: 'טקסט' }] };

test('sends exactly the given passages and parses the structured answer', async () => {
  const output = { found: true, answer: 'תשובה', citation_ids: ['A-101-addendum#2'], quote: 'טקסט' };
  reply = { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(output) }] };
  assert.deepEqual(await claudeAnswer(input), output);
  assert.deepEqual(JSON.parse(received.messages[0].content), input);
  assert.equal(received.output_config.format.type, 'json_schema');
});

test('a refusal is an error, so the caller falls back to quoting', async () => {
  reply = { stop_reason: 'refusal', content: [] };
  await assert.rejects(claudeAnswer(input), /No usable output \(refusal\)/);
});
