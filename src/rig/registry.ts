import { McpError, ErrorCodes } from "../mcp/errors";
import { DATASHEETS } from "./datasheets.generated";
import type { RigDatasheet, RigPoseValidation } from "./types";

/**
 * In-memory catalog over the extracted datasheets (`datashet/*.html` ->
 * `datasheets.generated.ts`). Pure data + range logic: no I/O, no transport
 * concerns, so it is trivially unit-testable and reusable by tools,
 * prompts, and resources alike.
 */
export class RigRegistry {
  private readonly byId = new Map<string, RigDatasheet>();

  constructor(datasheets: readonly RigDatasheet[] = DATASHEETS) {
    for (const sheet of datasheets) this.byId.set(sheet.id, sheet);
  }

  list(): RigDatasheet[] {
    return [...this.byId.values()];
  }

  /** Catalog summaries for `rig_list` / the `rig://datasheets` resource. */
  summaries() {
    return this.list().map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      sourceFile: r.sourceFile,
      viewBox: r.viewBox,
      parameterCount: r.parameters.length,
      parameters: r.parameters.map((p) => p.name),
      modes: r.modes,
      shapeCount: r.shapes.length,
      pivotCount: r.pivots.length,
      ...(r.variants ? { variants: r.variants } : {}),
    }));
  }

  get(id: string): RigDatasheet | undefined {
    return this.byId.get(id);
  }

  getOrThrow(id: string): RigDatasheet {
    const rig = this.byId.get(id);
    if (!rig) {
      throw new McpError(
        ErrorCodes.InvalidParams,
        `Unknown rig id '${id}'. Available: ${[...this.byId.keys()].join(", ")}`,
        { availableRigIds: [...this.byId.keys()] },
      );
    }
    return rig;
  }

  /**
   * Validate pose values against the datasheet ranges. Missing parameters
   * are fine (they fall back to defaults); unknown, non-numeric, and
   * out-of-range values are errors. `clampedValues` always holds a safe
   * version of every known numeric parameter provided.
   */
  validatePose(id: string, values: Record<string, unknown>): RigPoseValidation {
    const rig = this.getOrThrow(id);
    const known = new Map(rig.parameters.map((p) => [p.name, p]));
    const errors: RigPoseValidation["errors"] = [];
    const unknownParameters: string[] = [];
    const clampedValues: Record<string, number> = {};

    for (const [name, value] of Object.entries(values)) {
      const param = known.get(name);
      if (!param) {
        unknownParameters.push(name);
        continue;
      }
      if (typeof value !== "number" || !Number.isFinite(value)) {
        errors.push({
          parameter: name,
          message: `Parameter '${name}' must be a finite number`,
          value: typeof value === "number" ? value : undefined,
        });
        continue;
      }
      if (value < param.min || value > param.max) {
        errors.push({
          parameter: name,
          message: `Parameter '${name}'=${value} is outside range [${param.min}, ${param.max}]${param.unit ?? ""}`,
          value,
          min: param.min,
          max: param.max,
        });
      }
      clampedValues[name] = Math.min(param.max, Math.max(param.min, value));
    }
    if (unknownParameters.length > 0) {
      errors.push({
        parameter: unknownParameters.join(", "),
        message: `Unknown parameter(s) for rig '${id}': ${unknownParameters.join(", ")}`,
      });
    }

    return { rigId: id, valid: errors.length === 0, errors, unknownParameters, clampedValues };
  }

  /** Fill unspecified parameters with datasheet defaults. */
  resolveValues(rig: RigDatasheet, values: Record<string, unknown>): Record<string, number> {
    const resolved: Record<string, number> = {};
    for (const p of rig.parameters) {
      const v = values[p.name];
      resolved[p.name] = typeof v === "number" && Number.isFinite(v) ? v : p.defaultValue;
    }
    return resolved;
  }

  /**
   * Build SVG `transform` strings for parameters that have a known pivot
   * and target element (`translate(x y) rotate(v)` — the exact pattern the
   * datasheet demos apply to their joint groups). Parameters without a
   * pivot mapping (e.g. kepala's eye/mouth controls, kendaraan speed) are
   * reported as `unsupported` instead of fabricating a mapping.
   */
  buildTransforms(id: string, values: Record<string, unknown>) {
    const rig = this.getOrThrow(id);
    const resolved = this.resolveValues(rig, values);
    const transforms: Array<{
      parameter: string;
      targetId?: string;
      pivot?: [number, number];
      value: number;
      transform: string;
    }> = [];
    const unsupported: Array<{ parameter: string; reason: string }> = [];

    for (const param of rig.parameters) {
      const value = resolved[param.name]!;
      if (param.pivot && param.targetId) {
        const [x, y] = param.pivot;
        transforms.push({
          parameter: param.name,
          targetId: param.targetId,
          pivot: param.pivot,
          value,
          transform: `translate(${x} ${y}) rotate(${value})`,
        });
      } else {
        unsupported.push({
          parameter: param.name,
          reason:
            "No pivot/target transform mapping in the datasheet for this control; " +
            "it drives shapes procedurally (scale/translate/path) rather than a joint rotation.",
        });
      }
    }
    return { rigId: id, values: resolved, transforms, unsupported };
  }
}

/** Shared singleton built from the bundled datasheets. */
export const rigRegistry = new RigRegistry();
