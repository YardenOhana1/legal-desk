import { createApp } from './app.js';
import { claudeEnabled } from './answer/claude.js';
import { createAssistant } from './ask.js';
import { CLAUDE_MODEL, PORT } from './config.js';
import { loadIndex } from './kb/index-store.js';
import { createMeetingsClient } from './mcp/client.js';

const casesIndex = loadIndex('cases');
const publicIndex = loadIndex('public');
const meetings = createMeetingsClient();
const assistant = createAssistant({ casesIndex, publicIndex, meetings });

const server = createApp({ assistant, casesIndex, publicIndex }).listen(PORT, '127.0.0.1', (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Try: PORT=3001 npm start` : error.message);
    process.exit(1);
  }
  console.log(`Legal Desk: http://localhost:${server.address().port}`);
  console.log(`Answers: ${claudeEnabled() ? CLAUDE_MODEL : 'local quoting (no ANTHROPIC_API_KEY)'}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await meetings.close();
    process.exit(0);
  });
}
