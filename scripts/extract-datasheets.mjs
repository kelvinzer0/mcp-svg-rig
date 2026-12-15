#!/usr/bin/env node
/**
 * Extract structured rig datasheets from `datashet/*.html` into
 * `src/rig/datasheets.generated.ts`.
 *
 * Each HTML file is a self-contained SVG rig demo following one of two
 * patterns in this repo:
 *  - Joint rigs (panggung/anjing/ayam): `const J = { name: [x, y, min, max, 'Label'] }`
 *    where [x, y] is the joint pivot ("paku sendi"), plus `gerak` motion modes.
 *  - Control rigs (kepala/kendaraan): `const S = { name: ['Label', min, max] }`
 *    plus `M` motion modes (kendaraan additionally defines vehicle variants).
 *
 * Re-run after editing any datasheet:   npm run extract:datasheets
 * The generated TS is committed so the Worker bundle needs no filesystem.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const datashetDir = path.join(root, "datashet");
const outFile = path.join(root, "src/rig/datasheets.generated.ts");

const GEOMETRY_ATTRS = new Set([
  "id", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "d",
  "fill", "stroke", "stroke-width", "transform", "x1", "x2", "y1", "y2",
  "viewBox", "points",
]);

function slugify(fileName) {
  return fileName
    .replace(/\.html$/i, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseAttrs(attrText) {
  const attrs = {};
  for (const m of attrText.matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)) {
    if (GEOMETRY_ATTRS.has(m[1])) attrs[m[1]] = m[2];
  }
  return attrs;
}

function parseShapes(html) {
  const svgMatch = html.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/i);
  if (!svgMatch) return [];
  const shapes = [];
  for (const m of svgMatch[1].matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const attrs = parseAttrs(m[2]);
    shapes.push({
      tag: m[1].toLowerCase(),
      ...(attrs.id ? { id: attrs.id } : {}),
      attrs,
    });
  }
  return shapes;
}

/** `const J={kepala:[0,-78,-35,35,'Kepala'],...}` -> joint parameters + pivots. */
function parseJointParams(html) {
  const block = html.match(/const J\s*=\s*\{([\s\S]*?)\};/)?.[1];
  if (!block) return null;
  const params = [];
  const pivots = [];
  for (const m of block.matchAll(
    /(\w+):\s*\[(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),'([^']*)'\]/g,
  )) {
    const [, name, x, y, min, max, label] = m;
    params.push({
      name,
      label,
      min: Number(min),
      max: Number(max),
      defaultValue: 0,
      unit: "°",
      pivot: [Number(x), Number(y)],
      targetId: name,
      kind: "joint",
    });
    pivots.push({ name, elementId: name, x: Number(x), y: Number(y) });
  }
  // Badan is implicit in anjing/ayam: `J[k] || [0, 0, min, max, 'Badan']`, listed first.
  const fallback = html.match(/\|\|\s*\[0,0,(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),'([^']*)'\]/);
  if (fallback && !params.some((p) => p.name === "badan")) {
    params.unshift({
      name: "badan",
      label: fallback[3],
      min: Number(fallback[1]),
      max: Number(fallback[2]),
      defaultValue: 0,
      unit: "°",
      pivot: [0, 0],
      targetId: "badan",
      kind: "joint",
    });
    pivots.unshift({ name: "badan", elementId: "badan", x: 0, y: 0 });
  }
  return { params, pivots };
}

/** `const S={leher:['Leher',-35,35],...}` -> generic slider parameters. */
function parseControlParams(html) {
  const block = html.match(/const S\s*=\s*\{([\s\S]*?)\};/)?.[1];
  if (!block) return null;
  // kepala initializes one slider to 100 via `k==='buka'?100:0`
  const defaultHundred = html.match(/k==='(\w+)'\?100:0/)?.[1];
  const params = [];
  for (const m of block.matchAll(
    /(\w+):\s*\['([^']*)',(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]/g,
  )) {
    const [, name, label, min, max] = m;
    params.push({
      name,
      label,
      min: Number(min),
      max: Number(max),
      defaultValue: defaultHundred === name ? 100 : 0,
      kind: "control",
    });
  }
  return params;
}

/** Keys of `const M = {...}` / `const gerak = {...}` motion-mode objects. */
function parseModes(html) {
  const block = html.match(/const (?:M|gerak)\s*=\s*\{([\s\S]*?)\n\};/)?.[1];
  if (!block) return [];
  return [...block.matchAll(/(?:^|\n)\s*([A-Za-z_]\w*)\s*:/g)].map((m) => m[1]);
}

/** Vehicle variants: `Motor:{x:58,svg:...}` + wheel pivot `translate(${x} 30)`. */
function parseVariants(html) {
  const wheelY = Number(html.match(/translate\(\$\{x\}\s+(\d+(?:\.\d+)?)\)/)?.[1] ?? 30);
  const variants = [];
  for (const m of html.matchAll(/(\w+):\{x:(-?\d+(?:\.\d+)?),svg:/g)) {
    variants.push({ name: m[1], wheelOffsetX: Number(m[2]), wheelY });
  }
  return variants.length > 0 ? variants : undefined;
}

/**
 * Rotations applied directly by id, e.g. kepala:
 * `$('kepala').setAttribute('transform',`rotate(${n.leher})`)` -> pivot (0,0).
 */
function parseDirectRotations(html, params) {
  const pivots = [];
  for (const m of html.matchAll(
    /\$\('(\w+)'\)\.setAttribute\('transform',`rotate\(\$\{n\.(\w+)\}\)`\)/g,
  )) {
    const [, elementId, paramName] = m;
    const param = params.find((p) => p.name === paramName);
    if (param) {
      param.targetId = elementId;
      param.pivot = [0, 0];
      pivots.push({ name: paramName, elementId, x: 0, y: 0 });
    }
  }
  return pivots;
}

function extractRig(fileName) {
  const html = readFileSync(path.join(datashetDir, fileName), "utf8");
  const title = html.match(/<title>(.*?)<\/title>/i)?.[1]?.trim() ?? fileName;
  const description =
    html.match(/<meta name="claude:search" content="([^"]*)"/i)?.[1] ?? "";
  const viewBox = html.match(/<svg\b[^>]*viewBox="([^"]*)"/i)?.[1] ?? "";

  const joint = parseJointParams(html);
  let parameters;
  let pivots = [];
  if (joint) {
    parameters = joint.params;
    pivots = joint.pivots;
  } else {
    parameters = parseControlParams(html) ?? [];
    pivots = parseDirectRotations(html, parameters);
  }

  const variants = parseVariants(html);
  if (variants) {
    for (const v of variants) {
      pivots.push({ name: `${v.name}-roda-kiri`, x: -v.wheelOffsetX, y: v.wheelY });
      pivots.push({ name: `${v.name}-roda-kanan`, x: v.wheelOffsetX, y: v.wheelY });
    }
  }

  return {
    id: slugify(fileName),
    title,
    description,
    sourceFile: `datashet/${fileName}`,
    viewBox,
    parameters,
    modes: parseModes(html),
    shapes: parseShapes(html),
    pivots,
    ...(variants ? { variants } : {}),
  };
}

const files = readdirSync(datashetDir)
  .filter((f) => f.toLowerCase().endsWith(".html"))
  .sort((a, b) => a.localeCompare(b, "id"));

const rigs = files.map(extractRig);
for (const rig of rigs) {
  console.log(
    `${rig.id}: ${rig.parameters.length} params, ${rig.modes.length} modes, ${rig.shapes.length} shapes, ${rig.pivots.length} pivots`,
  );
}

const header = `/**
 * GENERATED FILE — do not edit by hand.
 *
 * Extracted from \`datashet/*.html\` by \`scripts/extract-datasheets.mjs\`.
 * Re-run \`npm run extract:datasheets\` after changing any datasheet.
 */
import type { RigDatasheet } from "./types";

export const DATASHEETS: RigDatasheet[] = `;
writeFileSync(outFile, header + JSON.stringify(rigs, null, 2) + ";\n", "utf8");
console.log(`wrote ${path.relative(root, outFile)} (${rigs.length} rigs)`);
