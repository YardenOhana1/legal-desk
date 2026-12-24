// Edits the simulated case system directly, like a clerk would. Not an MCP tool.
import fs from 'node:fs';
import { MEETINGS_FILE } from '../src/config.js';
import { toZonedIso } from '../src/mcp/meetings.js';

const [caseId, date, time] = process.argv.slice(2);
if (!caseId || !date || !time) {
  console.error('Usage: npm run set-meeting -- A-101 2030-05-14 11:30');
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(MEETINGS_FILE, 'utf8'));
if (!data.cases.includes(caseId)) {
  console.error(`Unknown case: ${caseId}`);
  process.exit(1);
}
toZonedIso(date, time, data.timezone); // throws on an invalid date
data.meetings = [...data.meetings.filter((m) => m.case_id !== caseId), { case_id: caseId, date, time }];
fs.writeFileSync(MEETINGS_FILE, `${JSON.stringify(data, null, 2)}\n`);
console.log(`${caseId}: next meeting is now ${date} ${time}`);
