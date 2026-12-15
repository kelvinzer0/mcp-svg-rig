import { McpError, ErrorCodes } from "../mcp/errors";
import {
  defineTool,
  jsonResult,
  textPrompt,
  type PromptRegistry,
  type ResourceRegistry,
  type ToolRegistry,
} from "../mcp/registry";
import { rigRegistry } from "../rig/registry";

/**
 * MCP surface for the rig datasheets in `datashet/`:
 * catalog access (`rig_list`, `rig_get_datasheet`), pose validation against
 * the datasheet parameter ranges (`rig_validate_pose`), SVG joint transform
 * generation (`rig_pose_transforms`), plus matching prompts/resources.
 */

export function registerRigTools(registry: ToolRegistry): void {
  registry.register(
    defineTool({
      name: "rig_list",
      title: "List rig datasheets",
      description:
        "List all SVG rig datasheets bundled with this server (head, biped chicken, quadruped dog, 2/4-wheel vehicle, stage doll), with their parameters and motion modes.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: () => jsonResult({ rigs: rigRegistry.summaries() }),
    }),
  );

  registry.register(
    defineTool<{ id: string }>({
      name: "rig_get_datasheet",
      title: "Get rig datasheet",
      description:
        "Get the full datasheet for one rig: every parameter (name, label, min/max range, default, pivot, target element), motion modes, SVG shapes/forms, joint pivots, and variants.",
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "Rig id from rig_list, e.g. 'rig-kepala'" } },
        required: ["id"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: ({ id }) => jsonResult(rigRegistry.getOrThrow(id)),
    }),
  );

  registry.register(
    defineTool<{ rigId: string; values: Record<string, unknown> }>({
      name: "rig_validate_pose",
      title: "Validate rig pose",
      description:
        "Validate proposed pose values against a rig datasheet's parameter ranges. Returns per-parameter errors for unknown/out-of-range values plus clamped (safe) values. Missing parameters fall back to defaults.",
      inputSchema: {
        type: "object",
        properties: {
          rigId: { type: "string", description: "Rig id from rig_list" },
          values: {
            type: "object",
            description: "Pose values keyed by parameter name, e.g. {\"tanganKiri\": 90}",
          },
        },
        required: ["rigId", "values"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: ({ rigId, values }) => jsonResult(rigRegistry.validatePose(rigId, values)),
    }),
  );

  registry.register(
    defineTool<{ rigId: string; values: Record<string, unknown> }>({
      name: "rig_pose_transforms",
      title: "Rig pose transforms",
      description:
        "Generate SVG transform strings (translate+rotate around each joint pivot) for a pose. Parameters without a pivot mapping are reported as unsupported. Throws if the pose is out of range — validate with rig_validate_pose first.",
      inputSchema: {
        type: "object",
        properties: {
          rigId: { type: "string", description: "Rig id from rig_list" },
          values: {
            type: "object",
            description: "Pose values keyed by parameter name",
          },
        },
        required: ["rigId", "values"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: ({ rigId, values }) => {
        const validation = rigRegistry.validatePose(rigId, values);
        if (!validation.valid) {
          throw new McpError(
            ErrorCodes.InvalidParams,
            `Invalid pose for rig '${rigId}': ${validation.errors.map((e) => e.message).join("; ")}`,
            { errors: validation.errors, clampedValues: validation.clampedValues },
          );
        }
        return jsonResult(rigRegistry.buildTransforms(rigId, values));
      },
    }),
  );
}

export function registerRigPrompts(registry: PromptRegistry): void {
  registry.register({
    name: "rig_buat_pose",
    title: "Buat pose rig",
    description:
      "Ask the model to create a pose (parameter values) for a rig datasheet, respecting each parameter's range.",
    arguments: [{ name: "rigId", description: "Rig id from rig_list", required: true }],
    handler: ({ rigId }) => {
      const rig = rigRegistry.getOrThrow(rigId);
      const lines = rig.parameters.map(
        (p) =>
          `- ${p.name} (${p.label}): ${p.min}..${p.max}${p.unit ?? ""}, default ${p.defaultValue}` +
          (p.pivot ? `, pivot [${p.pivot[0]}, ${p.pivot[1]}]` : ""),
      );
      return textPrompt(
        [
          `Buatkan pose untuk rig "${rig.title}" (${rig.id}).`,
          `Karakter gerak yang dikenal: ${rig.modes.join(", ")}.`,
          "Parameter dan rentangnya:",
          ...lines,
          "",
          "Balas hanya JSON berupa objek parameter->nilai, semua nilai di dalam rentang di atas.",
        ].join("\n"),
        `Buat pose untuk rig ${rig.title}.`,
      );
    },
  });
}

export function registerRigResources(registry: ResourceRegistry): void {
  registry.register({
    uri: "rig://datasheets",
    name: "Rig datasheet catalog",
    description: "Summary catalog of all bundled SVG rig datasheets (parameters + modes).",
    mimeType: "application/json",
    handler: () => [
      {
        uri: "rig://datasheets",
        mimeType: "application/json",
        text: JSON.stringify({ rigs: rigRegistry.summaries() }, null, 2),
      },
    ],
  });

  for (const rig of rigRegistry.list()) {
    const uri = `rig://datasheets/${rig.id}`;
    registry.register({
      uri,
      name: `${rig.title} datasheet`,
      description: rig.description,
      mimeType: "application/json",
      handler: () => [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(rig, null, 2),
        },
      ],
    });
  }
}
