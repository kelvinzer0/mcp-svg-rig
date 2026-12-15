import { describe, expect, it } from "vitest";
import { DATASHEETS } from "../src/rig/datasheets.generated";
import { RigRegistry, rigRegistry } from "../src/rig/registry";

describe("extracted rig datasheets (datashet/*.html)", () => {
  it("contains all five rigs", () => {
    expect(DATASHEETS.map((r) => r.id).sort()).toEqual([
      "panggung-rig-anti-pretel",
      "rig-anjing-berkaki-empat",
      "rig-ayam-berkaki-dua",
      "rig-kendaraan-roda-2-dan-4",
      "rig-kepala",
    ]);
  });

  it("extracts kepala parameters faithfully (ranges + buka default 100)", () => {
    const kepala = rigRegistry.getOrThrow("rig-kepala");
    const byName = new Map(kepala.parameters.map((p) => [p.name, p]));
    expect(byName.get("leher")).toMatchObject({ min: -35, max: 35, targetId: "kepala" });
    expect(byName.get("buka")).toMatchObject({ min: 0, max: 100, defaultValue: 100 });
    expect(byName.get("senyum")).toMatchObject({ min: -100, max: 100 });
    expect(kepala.modes).toEqual(
      expect.arrayContaining(["idle", "senang", "sedih", "marah", "kaget", "bicara"]),
    );
    expect(kepala.viewBox).toBe("-80 -140 160 170");
    expect(kepala.shapes.length).toBeGreaterThan(5);
  });

  it("extracts joint pivots and implicit badan for anjing/ayam", () => {
    const anjing = rigRegistry.getOrThrow("rig-anjing-berkaki-empat");
    const badan = anjing.parameters.find((p) => p.name === "badan")!;
    expect(badan).toMatchObject({ min: -35, max: 35 });
    const kepala = anjing.parameters.find((p) => p.name === "kepala")!;
    expect(kepala.pivot).toEqual([108, -10]);

    const panggung = rigRegistry.getOrThrow("panggung-rig-anti-pretel");
    const tanganKiri = panggung.parameters.find((p) => p.name === "tanganKiri")!;
    expect(tanganKiri).toMatchObject({ min: -165, max: 165, pivot: [-22, -72] });
  });

  it("extracts vehicle variants and wheel pivots", () => {
    const vehicle = rigRegistry.getOrThrow("rig-kendaraan-roda-2-dan-4");
    expect(vehicle.variants).toEqual([
      { name: "Motor", wheelOffsetX: 58, wheelY: 30 },
      { name: "Mobil", wheelOffsetX: 56, wheelY: 30 },
    ]);
    const laju = vehicle.parameters.find((p) => p.name === "laju")!;
    expect(laju).toMatchObject({ min: -100, max: 100 });
  });
});

describe("RigRegistry pose validation + transforms", () => {
  it("accepts in-range poses and applies defaults for missing ones", () => {
    const rig = rigRegistry.getOrThrow("rig-kepala");
    const resolved = rigRegistry.resolveValues(rig, { leher: 10 });
    expect(resolved.leher).toBe(10);
    expect(resolved.buka).toBe(100); // datasheet default
  });

  it("reports out-of-range and unknown parameters with clamped values", () => {
    const result = rigRegistry.validatePose("panggung-rig-anti-pretel", {
      tanganKiri: 999,
      bogus: 1,
    });
    expect(result.valid).toBe(false);
    expect(result.unknownParameters).toEqual(["bogus"]);
    expect(result.clampedValues.tanganKiri).toBe(165);
    expect(result.errors.map((e) => e.parameter)).toContain("tanganKiri");
  });

  it("rejects non-numeric values", () => {
    const result = rigRegistry.validatePose("rig-kepala", { leher: "miring" as unknown as number });
    expect(result.valid).toBe(false);
    expect(result.errors[0]!.message).toContain("finite number");
  });

  it("builds translate+rotate transforms for joint parameters only", () => {
    const built = rigRegistry.buildTransforms("panggung-rig-anti-pretel", { tanganKiri: 90 });
    const tangan = built.transforms.find((t) => t.parameter === "tanganKiri")!;
    expect(tangan.transform).toBe("translate(-22 -72) rotate(90)");
    expect(tangan.targetId).toBe("tanganKiri");

    // kepala: leher has a pivot mapping, lirikX does not.
    const head = rigRegistry.buildTransforms("rig-kepala", { leher: 12 });
    expect(head.transforms.map((t) => t.parameter)).toContain("leher");
    expect(head.transforms.find((t) => t.parameter === "leher")!.transform).toBe(
      "translate(0 0) rotate(12)",
    );
    expect(head.unsupported.map((u) => u.parameter)).toContain("lirikX");
  });

  it("throws a helpful error for unknown rig ids", () => {
    expect(() => rigRegistry.getOrThrow("nope")).toThrow(/Unknown rig id/);
    expect(new RigRegistry().list()).toHaveLength(5);
  });
});
