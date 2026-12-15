import { describe, expect, it } from "vitest";
import { parseSvgInfo, sanitizeSvg, validateSvg } from "../src/tools/svg";

const CLEAN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <title>Sample &amp; test</title>
  <circle cx="32" cy="32" r="10" fill="#fff"/>
  <path d="M0 0L10 10Z" fill="#000"/>
  <rect x="1" y="2" width="3" height="4"/>
  <text x="5" y="6">hi</text>
</svg>`;

describe("svg_info parsing", () => {
  it("extracts metadata and element counts", () => {
    const info = parseSvgInfo(CLEAN_SVG);
    expect(info.hasSvgTag).toBe(true);
    expect(info.viewBox).toBe("0 0 64 64");
    expect(info.width).toBe("64");
    expect(info.title).toBe("Sample & test");
    expect(info.elements.path).toBe(1);
    expect(info.elements.circle).toBe(1);
    expect(info.elements.rect).toBe(1);
    expect(info.elements.text).toBe(1);
    expect(info.bytes).toBeGreaterThan(100);
  });
});

describe("svg_validate", () => {
  it("accepts a clean svg with no issues", () => {
    const result = validateSvg(CLEAN_SVG);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("flags scripts, handlers, javascript: URLs, and unbalanced tags", () => {
    const dirty = `<svg onload="steal()"><script>alert(1)</script><a href="javascript:evil()">x</a><image href="https://tracker.example/pixel.png"/></svg><svg>`;
    const result = validateSvg(dirty);
    expect(result.valid).toBe(false);
    expect(result.issues.join(" ")).toMatch(/script/i);
    expect(result.issues.join(" ")).toMatch(/inline event handler/i);
    expect(result.issues.join(" ")).toMatch(/javascript:/i);
    expect(result.issues.join(" ")).toMatch(/Unbalanced/);
    expect(result.warnings.join(" ")).toMatch(/external http/);
  });

  it("returns a single issue for empty input", () => {
    expect(validateSvg("   ").issues).toEqual(["SVG input is empty"]);
  });
});

describe("svg_sanitize", () => {
  it("strips scripts, on* handlers, and javascript: URLs with counts", () => {
    const dirty = `<svg onload="steal()" onclick='x()'><script>alert(1)</script><script src="x.js"/><a href="javascript:evil()">x</a><circle r="5"/></svg>`;
    const { svg, removed } = sanitizeSvg(dirty);
    expect(removed.scripts).toBeGreaterThanOrEqual(1);
    expect(removed.eventHandlers).toBe(2);
    expect(removed.javascriptUrls).toBe(1);
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("onload");
    expect(svg).not.toContain("javascript:");
    expect(svg).toContain('href="#"');
    expect(svg).toContain("<circle");
  });

  it("respects opt-out flags", () => {
    const dirty = `<svg><script>alert(1)</script></svg>`;
    const { svg, removed } = sanitizeSvg(dirty, { stripScripts: false });
    expect(removed.scripts).toBe(0);
    expect(svg).toContain("<script>");
  });
});
