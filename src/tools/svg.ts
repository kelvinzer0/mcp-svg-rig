import {
  defineTool,
  jsonResult,
  textPrompt,
  type PromptRegistry,
  type ResourceRegistry,
  type ToolRegistry,
} from "../mcp/registry";
import { McpError, ErrorCodes } from "../mcp/errors";

/**
 * SVG tooling plugin (this repo's raison d'etre): lightweight, dependency-free
 * SVG inspection / validation / sanitization helpers that run fine inside a
 * Cloudflare Worker. Parsing is intentionally regex-based: enough for
 * metadata/counts and common security smells, NOT a full XML parser.
 */

const encoder = new TextEncoder();

function byteLength(text: string): number {
  return encoder.encode(text).length;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripTags(text: string): string {
  return decodeEntities(text.replace(/<[^>]*>/g, "").trim());
}

/** Extract one attribute value from the opening `<svg ...>` tag. */
function svgTagAttribute(svg: string, attribute: string): string | undefined {
  const tag = svg.match(/<svg\b([^>]*)>/i)?.[1];
  if (!tag) return undefined;
  const match = tag.match(new RegExp(`${attribute}\\s*=\\s*("[^"]*"|'[^']*')`, "i"));
  if (!match?.[1]) return undefined;
  return match[1].slice(1, -1).trim();
}

function countMatches(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length;
}

export interface SvgInfo {
  bytes: number;
  hasSvgTag: boolean;
  viewBox?: string;
  width?: string;
  height?: string;
  title?: string;
  elements: {
    total: number;
    path: number;
    circle: number;
    rect: number;
    text: number;
    image: number;
    script: number;
  };
}

export function parseSvgInfo(svg: string): SvgInfo {
  const titleMatch = svg.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return {
    bytes: byteLength(svg),
    hasSvgTag: /<svg\b/i.test(svg),
    viewBox: svgTagAttribute(svg, "viewBox"),
    width: svgTagAttribute(svg, "width"),
    height: svgTagAttribute(svg, "height"),
    title: titleMatch?.[1] ? stripTags(titleMatch[1]) : undefined,
    elements: {
      total: countMatches(svg, /<[a-zA-Z][\w:-]*/g),
      path: countMatches(svg, /<path\b/gi),
      circle: countMatches(svg, /<circle\b/gi),
      rect: countMatches(svg, /<rect\b/gi),
      text: countMatches(svg, /<text\b/gi),
      image: countMatches(svg, /<image\b/gi),
      script: countMatches(svg, /<script\b/gi),
    },
  };
}

export interface SvgValidation {
  valid: boolean;
  issues: string[];
  warnings: string[];
}

export function validateSvg(svg: string): SvgValidation {
  const issues: string[] = [];
  const warnings: string[] = [];

  if (!svg || !svg.trim()) {
    return { valid: false, issues: ["SVG input is empty"], warnings };
  }
  if (!/<svg\b/i.test(svg)) issues.push("No opening <svg> tag found");

  const openCount = countMatches(svg, /<svg\b/gi);
  const closeCount = countMatches(svg, /<\/svg\s*>/gi);
  if (openCount !== closeCount) {
    issues.push(`Unbalanced <svg> tags: ${openCount} opening vs ${closeCount} closing`);
  }

  const info = parseSvgInfo(svg);
  if (!info.viewBox && !info.width && !info.height) {
    warnings.push("No viewBox, width, or height on <svg>: rendering size is unpredictable");
  }
  if (!svgTagAttribute(svg, "xmlns")) {
    warnings.push("Missing xmlns namespace on <svg> (required for standalone SVG files)");
  }
  if (info.elements.script > 0) {
    issues.push("Contains <script> elements, which are unsafe in untrusted SVG");
  }
  if (/\son\w+\s*=/i.test(svg)) {
    issues.push("Contains inline event handler attributes (on*)");
  }
  if (/(?:href|xlink:href)\s*=\s*["']\s*javascript:/i.test(svg)) {
    issues.push("Contains javascript: URLs in href attributes");
  }
  if (/(?:href|xlink:href)\s*=\s*["']\s*https?:\/\//i.test(svg)) {
    warnings.push("References external http(s) resources; may leak requests/tracking");
  }
  if (!info.title) {
    warnings.push("No <title> element (accessibility: screen readers get no label)");
  }

  return { valid: issues.length === 0, issues, warnings };
}

export interface SvgSanitizeResult {
  svg: string;
  removed: {
    scripts: number;
    eventHandlers: number;
    javascriptUrls: number;
  };
}

export function sanitizeSvg(
  svg: string,
  opts: {
    stripScripts?: boolean;
    stripEventHandlers?: boolean;
    stripJavascriptUrls?: boolean;
  } = {},
): SvgSanitizeResult {
  const stripScripts = opts.stripScripts ?? true;
  const stripEventHandlers = opts.stripEventHandlers ?? true;
  const stripJavascriptUrls = opts.stripJavascriptUrls ?? true;
  const removed = { scripts: 0, eventHandlers: 0, javascriptUrls: 0 };
  let out = svg;

  if (stripScripts) {
    out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, () => {
      removed.scripts++;
      return "";
    });
    out = out.replace(/<script\b[^>]*(?:\/>|>)/gi, (m) => {
      if (m.trimEnd().endsWith("/>")) {
        removed.scripts++;
        return "";
      }
      return m;
    });
  }

  if (stripEventHandlers) {
    out = out.replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, () => {
      removed.eventHandlers++;
      return "";
    });
  }

  if (stripJavascriptUrls) {
    out = out.replace(
      /((?:xlink:href|href)\s*=\s*)["']\s*javascript:[^"']*["']/gi,
      (_m, prefix: string) => {
        removed.javascriptUrls++;
        return `${prefix}"#"`;
      },
    );
  }

  return { svg: out, removed };
}

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="mcp-svg-rig sample">
  <title>mcp-svg-rig sample logo</title>
  <circle cx="32" cy="32" r="30" fill="#f6821f"/>
  <path d="M14 42 L32 18 L50 42 Z" fill="#ffffff"/>
</svg>`;

export function registerSvgTools(registry: ToolRegistry): void {
  registry.register(
    defineTool<{ svg: string }>({
      name: "svg_info",
      title: "SVG info",
      description:
        "Parse basic metadata from an SVG string: size, viewBox, dimensions, title, element counts.",
      inputSchema: {
        type: "object",
        properties: { svg: { type: "string", description: "Raw SVG markup" } },
        required: ["svg"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: ({ svg }) => {
        const info = parseSvgInfo(svg);
        if (!info.hasSvgTag) {
          throw new McpError(ErrorCodes.InvalidParams, "Input does not contain an <svg> tag");
        }
        return jsonResult(info);
      },
    }),
  );

  registry.register(
    defineTool<{ svg: string }>({
      name: "svg_validate",
      title: "SVG validate",
      description:
        "Validate an SVG string: unbalanced tags, missing viewBox/xmlns/title, scripts, inline handlers, javascript: URLs, external references.",
      inputSchema: {
        type: "object",
        properties: { svg: { type: "string", description: "Raw SVG markup" } },
        required: ["svg"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: async ({ svg }, ctx) => {
        await ctx.sendProgress(50, 100, "validating svg");
        const result = validateSvg(svg);
        await ctx.sendProgress(100, 100, "validation complete");
        return jsonResult(result);
      },
    }),
  );

  registry.register(
    defineTool<{
      svg: string;
      stripScripts?: boolean;
      stripEventHandlers?: boolean;
      stripJavascriptUrls?: boolean;
    }>({
      name: "svg_sanitize",
      title: "SVG sanitize",
      description:
        "Strip <script> elements, inline on* handler attributes, and javascript: URLs from an SVG string. Best-effort clean-up, not a full XML sanitizer.",
      inputSchema: {
        type: "object",
        properties: {
          svg: { type: "string", description: "Raw SVG markup" },
          stripScripts: { type: "boolean" },
          stripEventHandlers: { type: "boolean" },
          stripJavascriptUrls: { type: "boolean" },
        },
        required: ["svg"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      handler: ({ svg, stripScripts, stripEventHandlers, stripJavascriptUrls }) => {
        const result = sanitizeSvg(svg, {
          stripScripts,
          stripEventHandlers,
          stripJavascriptUrls,
        });
        return jsonResult({
          removed: result.removed,
          beforeBytes: byteLength(svg),
          afterBytes: byteLength(result.svg),
          svg: result.svg,
        });
      },
    }),
  );
}

export function registerSvgPrompts(registry: PromptRegistry): void {
  registry.register({
    name: "svg_review",
    title: "Review an SVG",
    description:
      "Ask the model to review an SVG for accessibility, security, and performance issues.",
    arguments: [
      { name: "svg", description: "Raw SVG markup to review", required: true },
      { name: "focus", description: "Optional focus: accessibility | security | performance" },
    ],
    handler: ({ svg, focus }) =>
      textPrompt(
        [
          `Please review the following SVG${focus ? ` with a focus on ${focus}` : " for accessibility, security, and performance"}.`,
          "Call out concrete problems and suggest a fixed version.",
          "",
          svg,
        ].join("\n"),
        "Review the supplied SVG markup.",
      ),
  });
}

export function registerSvgResources(registry: ResourceRegistry): void {
  registry.register({
    uri: "svg://examples/sample-logo.svg",
    name: "Sample logo SVG",
    description: "A tiny valid SVG used as a reference/example asset.",
    mimeType: "image/svg+xml",
    handler: () => [
      {
        uri: "svg://examples/sample-logo.svg",
        mimeType: "image/svg+xml",
        text: SAMPLE_SVG,
      },
    ],
  });
}
