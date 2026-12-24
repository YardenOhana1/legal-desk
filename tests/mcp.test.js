import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'legal-desk-')), 'meetings.json');
const write = (meetings) => fs.writeFileSync(file, JSON.stringify({ timezone: 'Asia/Jerusalem', cases: ['A-101', 'B-202'], meetings }));
write([{ case_id: 'A-101', date: '2030-05-12', time: '10:00' }]);
process.env.MEETINGS_FILE = file;

const { createMeetingsClient } = await import('../src/mcp/client.js');
const { findNextMeeting, toZonedIso } = await import('../src/mcp/meetings.js');
const client = createMeetingsClient();
after(async () => {
  await client.close();
  fs.rmSync(path.dirname(file), { recursive: true });
});

test('R5, R6: the real MCP server returns the meeting, and the update, over stdio', async () => {
  assert.deepEqual(await client.getNextMeeting('A-101'), {
    status: 'scheduled', case_id: 'A-101', starts_at: '2030-05-12T10:00:00+03:00', timezone: 'Asia/Jerusalem',
  });
  write([{ case_id: 'A-101', date: '2030-05-14', time: '11:30' }]);
  assert.equal((await client.getNextMeeting('A-101')).starts_at, '2030-05-14T11:30:00+03:00');
});

test('R6: explicit states when there is no meeting or no such case', async () => {
  assert.equal((await client.getNextMeeting('B-202')).status, 'no_meeting');
  assert.equal((await client.getNextMeeting('Z-999')).status, 'unknown_case');
});

test('R12: invalid source data is an error, and the next call recovers', async () => {
  write([{ case_id: 'A-101', date: '2030-02-31', time: '10:00' }]);
  await assert.rejects(client.getNextMeeting('A-101'), /Invalid meeting time/);
  write([]);
  assert.equal((await client.getNextMeeting('A-101')).status, 'no_meeting');
});

test('past meetings are skipped and the earliest future one is returned', () => {
  const data = {
    timezone: 'Asia/Jerusalem', cases: ['A-101'],
    meetings: ['2031-01-01', '2020-01-01', '2030-06-01'].map((date) => ({ case_id: 'A-101', date, time: '09:00' })),
  };
  assert.equal(findNextMeeting(data, 'A-101', new Date('2026-12-24')).starts_at, '2030-06-01T09:00:00+03:00');
});

test('winter and summer offsets', () => {
  assert.equal(toZonedIso('2030-01-10', '10:00', 'Asia/Jerusalem'), '2030-01-10T10:00:00+02:00');
  assert.equal(toZonedIso('2030-07-10', '10:00', 'Asia/Jerusalem'), '2030-07-10T10:00:00+03:00');
});
