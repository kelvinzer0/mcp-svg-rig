import type { PromptRegistry, ResourceRegistry, ToolRegistry } from "../mcp/registry";
import { registerExampleTools } from "./example";
import { registerRigPrompts, registerRigResources, registerRigTools } from "./rig";
import { registerSvgPrompts, registerSvgResources, registerSvgTools } from "./svg";

/**
 * Composition point for all server plugins. To add a feature module:
 * 1. create `src/tools/<feature>.ts` exporting `register<Feature>Tools(registry)`
 * 2. call it below
 * Nothing else (transport, session, worker entry) needs to change.
 */
export function registerAllTools(registry: ToolRegistry): void {
  registerExampleTools(registry);
  registerSvgTools(registry);
  registerRigTools(registry);
}

export function registerAllPrompts(registry: PromptRegistry): void {
  registerSvgPrompts(registry);
  registerRigPrompts(registry);
}

export function registerAllResources(registry: ResourceRegistry): void {
  registerSvgResources(registry);
  registerRigResources(registry);
}
