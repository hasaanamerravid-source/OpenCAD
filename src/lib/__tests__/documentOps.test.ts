import { describe, expect, it } from "vitest";
import {
  addLayer,
  combinedBounds,
  createDefaultDocument,
  createLayer,
  defaultSettings,
  deleteLayer,
  layerNameExists,
  rotateEntities,
  selectionBounds,
  uniqueLayerName,
  updateLayer,
} from "../documentOps";
import { createLine } from "../geometry";

describe("document defaults", () => {
  it("uses textHeight 10 and version 1.1.1 metadata without a profile", () => {
    expect(defaultSettings().textHeight).toBe(10);
    const doc = createDefaultDocument();
    expect(doc.entities).toEqual([]);
    expect(doc.settings.textHeight).toBe(10);
    expect(doc.metadata.generator).toBe("OpenCAD 1.1.1");
    expect(doc.metadata.profile).toBeUndefined();
  });
});

describe("layer names and layer 0 protection", () => {
  it("enforces unique layer names case-insensitively", () => {
    let doc = createDefaultDocument();
    doc = addLayer(doc, createLayer("walls", "#ffffff"));
    expect(doc.layers.some((layer) => layer.name === "Walls 2")).toBe(true);
    expect(layerNameExists(doc, "WALLS")).toBe(true);
    expect(uniqueLayerName(doc, "Walls")).toBe("Walls 3");

    const walls = doc.layers.find((layer) => layer.name === "Walls")!;
    const unchanged = updateLayer(doc, { ...walls, name: "walls 2" });
    expect(unchanged).toBe(doc);
  });

  it("protects layer 0 from renaming and deletion", () => {
    let doc = createDefaultDocument();
    const layer0 = doc.layers[0];
    expect(updateLayer(doc, { ...layer0, name: "Base" })).toBe(doc);
    expect(deleteLayer(doc, layer0.id)).toBe(doc);
    expect(doc.layers[0].name).toBe("0");
  });
});

describe("bounds and shared rotation", () => {
  it("computes combined and selection bounds", () => {
    const doc = createDefaultDocument();
    const a = createLine({ x: 0, y: 0 }, { x: 10, y: 0 }, doc.layers[0].id);
    const b = createLine({ x: 30, y: 20 }, { x: 40, y: 20 }, doc.layers[0].id);
    doc.entities = [a, b];
    expect(combinedBounds([a, b])).toEqual({ minX: 0, minY: 0, maxX: 40, maxY: 20 });
    expect(selectionBounds(doc, [a.id, b.id])).toEqual({
      minX: 0,
      minY: 0,
      maxX: 40,
      maxY: 20,
    });
  });

  it("rotates every entity around the same supplied origin", () => {
    const doc = createDefaultDocument();
    const a = createLine({ x: 0, y: 0 }, { x: 10, y: 0 }, doc.layers[0].id);
    const b = createLine({ x: 30, y: 20 }, { x: 40, y: 20 }, doc.layers[0].id);
    doc.entities = [a, b];
    const origin = { x: 20, y: 10 };
    const rotated = rotateEntities(doc, [a.id, b.id], Math.PI / 2, origin);
    const first = rotated.entities[0];
    const second = rotated.entities[1];
    if (first.type !== "line" || second.type !== "line") throw new Error("expected lines");
    // 90° CCW about (20, 10): (x, y) -> (30 - y, x - 10)
    expect(first.start.x).toBeCloseTo(30, 6);
    expect(first.start.y).toBeCloseTo(-10, 6);
    expect(second.start.x).toBeCloseTo(10, 6);
    expect(second.start.y).toBeCloseTo(20, 6);
  });
});
