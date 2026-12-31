import { describe, expect, it } from "vitest";
import {
  dimensionGeometry,
  entityBounds,
  hitTestEntity,
  parseCoordinateInput,
  parseNumber,
} from "../geometry";
import type { DimensionEntity } from "../../types/cad";

describe("parseNumber", () => {
  it("accepts plain decimal numbers", () => {
    expect(parseNumber("12.5")).toBe(12.5);
    expect(parseNumber(" -3 ")).toBe(-3);
    expect(parseNumber("1e3")).toBe(1000);
    expect(parseNumber(".25")).toBe(0.25);
  });

  it("rejects commas instead of stripping them", () => {
    expect(parseNumber("1,5")).toBeNull();
    expect(parseNumber("10, 0")).toBeNull();
    expect(parseNumber("1,000")).toBeNull();
    expect(parseNumber("@10,0")).toBeNull();
  });

  it("rejects non-decimal or empty strings", () => {
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("   ")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("0x10")).toBeNull();
    expect(parseNumber("Infinity")).toBeNull();
  });
});

describe("parseCoordinateInput", () => {
  const ref = { x: 100, y: 50 };

  it("parses absolute cartesian coordinates", () => {
    expect(parseCoordinateInput("10,20", ref)?.point).toEqual({ x: 10, y: 20 });
    expect(parseCoordinateInput("10 20", ref)?.point).toEqual({ x: 10, y: 20 });
  });

  it("parses relative cartesian coordinates against the reference", () => {
    const result = parseCoordinateInput("@10,0", ref);
    expect(result?.point).toEqual({ x: 110, y: 50 });
    expect(result?.relative).toBe(true);
    expect(result?.kind).toBe("cartesian");
  });

  it("parses absolute polar coordinates from the origin", () => {
    const result = parseCoordinateInput("10<90", ref);
    expect(result?.kind).toBe("polar");
    expect(result?.relative).toBe(false);
    expect(result?.point.x).toBeCloseTo(0, 6);
    expect(result?.point.y).toBeCloseTo(10, 6);
  });

  it("parses relative polar coordinates against the reference", () => {
    const result = parseCoordinateInput("@10<90", ref);
    expect(result?.kind).toBe("polar");
    expect(result?.relative).toBe(true);
    expect(result?.point.x).toBeCloseTo(100, 6);
    expect(result?.point.y).toBeCloseTo(60, 6);
  });

  it("parses a bare direct distance along the cursor direction", () => {
    const result = parseCoordinateInput("25", { x: 0, y: 0 }, { x: 3, y: 4 });
    expect(result?.kind).toBe("distance");
    expect(result?.point.x).toBeCloseTo(15, 6);
    expect(result?.point.y).toBeCloseTo(20, 6);
  });

  it("rejects ambiguous or non-numeric input", () => {
    expect(parseCoordinateInput("PL", ref)).toBeNull();
    expect(parseCoordinateInput("REC", ref)).toBeNull();
    expect(parseCoordinateInput("@", ref)).toBeNull();
    expect(parseCoordinateInput("1,2,3", ref)).toBeNull();
  });
});

describe("dimension text height", () => {
  const dimension: DimensionEntity = {
    id: "dim_1",
    type: "dimension",
    layerId: "layer_0",
    // Short span so the label, not the dimension line, dominates the width.
    start: { x: 0, y: 0 },
    end: { x: 4, y: 0 },
    dimLine: { x: 2, y: -20 },
    text: null,
  };

  it("defaults to 10 world units and scales with textHeight", () => {
    expect(dimensionGeometry(dimension).textHeight).toBe(10);
    const small = entityBounds(dimension)!;
    const large = entityBounds(dimension, 25)!;
    expect(large.minY).toBeLessThan(small.minY);
    expect(large.maxY).toBeGreaterThan(small.maxY);
    expect(large.maxX - large.minX).toBeGreaterThan(small.maxX - small.minX);
  });

  it("uses textHeight consistently for hit testing the label", () => {
    const dim = dimensionGeometry(dimension, 24);
    const labelPoint = { x: dim.mid.x, y: dim.mid.y + 18 };
    expect(hitTestEntity(dimension, labelPoint, 1, 10)).toBe(false);
    expect(hitTestEntity(dimension, labelPoint, 1, 24)).toBe(true);
  });
});
