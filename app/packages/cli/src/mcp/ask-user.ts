import {
  CallToolResult,
  ClientCapabilities,
  CLIENT_CAPABILITIES_META_KEY,
  inputRequired,
  InputRequiredResult,
  inputResponse,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server';

const ResponseKey = 'confirm';

/** An app that can't ask only has its own prompt for running a tool. */
export function canAskUser(server: McpServer, { mcpReq }: ServerContext): boolean {
  const envelope: { [CLIENT_CAPABILITIES_META_KEY]?: ClientCapabilities } | undefined = mcpReq.envelope;
  const capabilities = envelope?.[CLIENT_CAPABILITIES_META_KEY] ?? server.server.getClientCapabilities();
  const elicitation = capabilities?.elicitation;
  return !!elicitation && (!!elicitation.form || !elicitation.url);
}

/**
 * Returns a result for the tool to return, or undefined once the user has accepted. The app calls the tool again with the
 * answer.
 */
export function askUser(
  server: McpServer,
  context: ServerContext,
  message: string,
): CallToolResult | InputRequiredResult | undefined {
  if (!canAskUser(server, context)) {
    return undefined;
  }
  const response = inputResponse(context.mcpReq.inputResponses, ResponseKey);
  if (response.kind !== 'elicit') {
    const requestedSchema = { type: 'object' as const, properties: {} };
    return inputRequired({ inputRequests: { [ResponseKey]: inputRequired.elicit({ message, requestedSchema }) } });
  }
  return response.action === 'accept'
    ? undefined
    : { content: [{ type: 'text', text: 'The user did not accept. Nothing was changed.' }] };
}
