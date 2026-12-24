import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { MEETINGS_FILE, ROOT } from '../config.js';

const TIMEOUT_MS = 8000;

/** MCP client of the backend. Starts the server process on first use and restarts it if it dies. */
export function createMeetingsClient({ serverFile = path.join(ROOT, 'src', 'mcp', 'server.js') } = {}) {
  let connecting = null;

  function connect() {
    connecting ??= (async () => {
      const client = new Client({ name: 'legal-desk-backend', version: '1.0.0' });
      client.onclose = () => { connecting = null; };
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [serverFile],
        env: { MEETINGS_FILE },
        stderr: 'ignore',
      });
      await client.connect(transport, { timeout: TIMEOUT_MS });
      return client;
    })().catch((error) => {
      connecting = null;
      throw error;
    });
    return connecting;
  }

  return {
    async getNextMeeting(caseId) {
      const client = await connect();
      const result = await client.callTool(
        { name: 'get_next_meeting', arguments: { case_id: caseId } },
        undefined,
        { timeout: TIMEOUT_MS },
      );
      if (result.isError) throw new Error(result.content?.[0]?.text ?? 'MCP tool error');
      return result.structuredContent;
    },
    async close() {
      const client = await connecting?.catch(() => null);
      await client?.close();
    },
  };
}
