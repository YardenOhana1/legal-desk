#!/usr/bin/env node
// MCP server of the simulated case-management system. One read-only tool.
import fs from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { MEETINGS_FILE } from '../config.js';
import { findNextMeeting } from './meetings.js';

const server = new McpServer({ name: 'legal-desk-case-system', version: '1.0.0' });

server.registerTool(
  'get_next_meeting',
  {
    title: 'Next client meeting',
    description: 'Returns the next scheduled client meeting of a case, or an explicit no_meeting status. Read only.',
    inputSchema: { case_id: z.string().describe('Case identifier, for example A-101') },
    outputSchema: {
      status: z.enum(['scheduled', 'no_meeting', 'unknown_case']),
      case_id: z.string(),
      starts_at: z.string().optional().describe('ISO 8601 with UTC offset'),
      timezone: z.string().optional(),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ case_id }) => {
    // Read on every call: a change in the source is visible to the next question.
    const data = JSON.parse(fs.readFileSync(MEETINGS_FILE, 'utf8'));
    const result = findNextMeeting(data, case_id, new Date());
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
  },
);

await server.connect(new StdioServerTransport());
