import { createApp } from './app.js';
import { loadModel } from './answer/model.js';
import { createAssistant } from './ask.js';
import { PORT } from './config.js';
import { loadIndex } from './kb/index-store.js';
import { createMeetingsClient } from './mcp/client.js';

const casesIndex = loadIndex('cases');
const publicIndex = loadIndex('public');
const meetings = createMeetingsClient();
const model = await loadModel();
const assistant = createAssistant({ casesIndex, publicIndex, meetings, model });

const server = createApp({ assistant, casesIndex, publicIndex, modelName: model?.name }).listen(PORT, '127.0.0.1', (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Try: PORT=3001 npm start` : error.message);
    process.exit(1);
  }
  console.log(`Legal Desk: http://localhost:${server.address().port}`);
  console.log(`Answers: ${model ? `${model.name}, running on this computer` : 'direct quotes (optional model: npm run setup:model)'}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await Promise.allSettled([meetings.close(), model?.dispose()]);
    process.exit(0);
  });
}
