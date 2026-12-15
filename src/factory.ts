import type { AppConfig } from "./config";
import { McpServer } from "./mcp/server";
import { PromptRegistry, ResourceRegistry, ToolRegistry } from "./mcp/registry";
import { InMemorySessionManager, type SessionHost } from "./session/session";
import { registerAllPrompts, registerAllResources, registerAllTools } from "./tools/index";

/**
 * Composition root: builds the transport-agnostic McpServer from config.
 * The Worker entry (memory mode) and the Durable Object both call this, so
 * the tool/prompt/resource surface is identical in every deployment mode.
 */
export function createMcpServer(config: AppConfig): McpServer {
  const tools = new ToolRegistry();
  const prompts = new PromptRegistry();
  const resources = new ResourceRegistry();
  registerAllTools(tools);
  registerAllPrompts(prompts);
  registerAllResources(resources);

  return new McpServer({
    serverInfo: { name: config.serverName, version: config.serverVersion },
    instructions: config.instructions,
    tools,
    prompts,
    resources,
    supportedProtocolVersions: config.supportedProtocolVersions,
    latestProtocolVersion: config.latestProtocolVersion,
  });
}

export interface McpApp {
  server: McpServer;
  sessions: SessionHost;
  config: AppConfig;
}

/** App backed by a single in-memory session map (local dev / tests / fallback). */
export function createInMemoryApp(config: AppConfig): McpApp {
  return {
    server: createMcpServer(config),
    sessions: new InMemorySessionManager(config.maxStoredEvents),
    config,
  };
}

/** App backed by a caller-supplied session host (used by the Durable Object). */
export function createAppWithSessionHost(config: AppConfig, sessions: SessionHost): McpApp {
  return {
    server: createMcpServer(config),
    sessions,
    config,
  };
}
