import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createMcpServer } from '../mcp/server';

/** The protocol uses stdout. Messages for a person have to go to stderr. */
export function mcp() {
  if (process.stdin.isTTY) {
    console.error('An AI app starts this command. Run "liftlog mcp --help" to see how to add LiftLog to an app.');
  }
  serveStdio(createMcpServer, { onerror: (error) => console.error(error.message) });
}
