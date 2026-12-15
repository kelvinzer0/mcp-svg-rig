/**
 * Structured rig datasheet model.
 *
 * Source of truth on disk: the self-contained HTML demos in `datashet/`
 * (each embeds an SVG character, joint/slider parameters with min/max
 * ranges and pivot points — "paku sendi" — plus named pose/motion modes).
 * `scripts/extract-datasheets.mjs` parses those files into
 * `src/rig/datasheets.generated.ts`; this module is the typed view the MCP
 * tools/resources layer consumes. Workers cannot read the filesystem at
 * runtime, so the extracted data is bundled as normal TS modules.
 */

export interface RigParameter {
  /** Slider/joint key used in pose values, e.g. `tanganKiri`. */
  name: string;
  /** Indonesian slider label from the datasheet, e.g. `Tangan kiri`. */
  label: string;
  min: number;
  max: number;
  /** Default value (slider initial position). */
  defaultValue: number;
  /** Display unit as rendered by the datasheet slider (`°` for joints). */
  unit?: string;
  /** Pivot point `[x, y]` in SVG coords for rotate-around-joint parameters. */
  pivot?: [number, number];
  /** SVG element id this parameter transforms, when known. */
  targetId?: string;
  /** `joint` = rotate around pivot; `control` = generic slider value. */
  kind: "joint" | "control";
}

export interface RigPivot {
  name: string;
  elementId?: string;
  x: number;
  y: number;
}

export interface RigShape {
  tag: string;
  id?: string;
  /** Geometry/presentation attributes as written in the datasheet SVG. */
  attrs: Record<string, string>;
}

export interface RigVariant {
  name: string;
  /** Horizontal wheel offset from center (vehicle rigs). */
  wheelOffsetX?: number;
  /** Wheel pivot Y coordinate (vehicle rigs). */
  wheelY?: number;
}

export interface RigDatasheet {
  /** Slug derived from the datasheet filename, e.g. `rig-kepala`. */
  id: string;
  title: string;
  description: string;
  /** Path of the source HTML datasheet inside this repo. */
  sourceFile: string;
  viewBox: string;
  parameters: RigParameter[];
  /** Named motion/pose modes from the datasheet (idle, jalan, ...). */
  modes: string[];
  /** Static SVG shapes/forms found in the datasheet illustration. */
  shapes: RigShape[];
  /** Joint pivot points ("paku sendi") with optional owning element. */
  pivots: RigPivot[];
  variants?: RigVariant[];
}

export interface RigParameterError {
  parameter: string;
  message: string;
  value?: number;
  min?: number;
  max?: number;
}

export interface RigPoseValidation {
  rigId: string;
  valid: boolean;
  errors: RigParameterError[];
  unknownParameters: string[];
  /** Values clamped into range — handy for clients that want a safe pose. */
  clampedValues: Record<string, number>;
}
