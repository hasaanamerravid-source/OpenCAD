import { describe, expect, it } from "vitest";
import type { CadDocument, Entity } from "../../types/cad";
import { createDefaultDocument } from "../documentOps";
import { snapPoint, type SnapOptions } from "../snap";

function docWith(entities: Entity[], locked = false, visible = true): CadDocument {
  const doc = createDefaultDocument();
  doc.layers[0].locked = locked;
  doc.layers[0].visible = visible;
  doc.entities = entities;
  return doc;
}

const options: SnapOptions = {
  grid: false,
  gridSpacing: 5,
  objectSnap: true,
  snapSpacing: 5,
  snapEnabled: false,
  aperture: 2,
};

describe("snapPoint", () => {
  it("snaps to arc endpoints, midpoint, center and quadrants", () => {
    const arc: Entity = {
      id: "arc_1",
      type: "arc",
      layerId: "layer_0",
      center: { x: 0, y: 0 },
      radius: 100,
      startAngle: 0,
      sweepAngle: Math.PI / 2,
    };
    const doc = docWith([arc]);

    expect(snapPoint({ x: 100.5, y: 0.4 }, doc, options)).toMatchObject({
      kind: "endpoint",
      entityId: "arc_1",
    });
    expect(snapPoint({ x: -0.3, y: 99.8 }, doc, options)).toMatchObject({
      kind: "endpoint",
      entityId: "arc_1",
    });
    expect(snapPoint({ x: 71, y: 71 }, doc, options)).toMatchObject({
      kind: "midpoint",
      entityId: "arc_1",
    });
    expect(snapPoint({ x: 0.5, y: -0.5 }, doc, options)).toMatchObject({
      kind: "center",
      entityId: "arc_1",
    });
  });

  it("snaps to a quadrant in the interior of an arc", () => {
    // 10°..120° arc: the 90° quadrant is interior and distinct from the
    // arc midpoint (65°) and both endpoints.
    const arc: Entity = {
      id: "arc_q",
      type: "arc",
      layerId: "layer_0",
      center: { x: 0, y: 0 },
      radius: 100,
      startAngle: (10 * Math.PI) / 180,
      sweepAngle: (110 * Math.PI) / 180,
    };
    const result = snapPoint({ x: 0.4, y: 100.3 }, docWith([arc]), options);
    expect(result.kind).toBe("quadrant");
    expect(result.entityId).toBe("arc_q");
    expect(result.point.x).toBeCloseTo(0, 6);
    expect(result.point.y).toBeCloseTo(100, 6);
  });

  it("snaps to locked layers but ignores hidden layers", () => {
    const line: Entity = {
      id: "line_1",
      type: "line",
      layerId: "layer_0",
      start: { x: 0, y: 0 },
      end: { x: 100, y: 0 },
    };
    expect(snapPoint({ x: 0.5, y: 0.5 }, docWith([line], true), options).kind).toBe(
      "endpoint",
    );
    expect(snapPoint({ x: 0.5, y: 0.5 }, docWith([line], false, false), options).kind).toBe(
      "none",
    );
  });

  it("snaps to the midpoint of the closing segment of a closed polyline", () => {
    const polyline: Entity = {
      id: "poly_1",
      type: "polyline",
      layerId: "layer_0",
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
    };
    // Closing segment runs from (0,100) back to (0,0); its midpoint is (0,50).
    const result = snapPoint({ x: 0.4, y: 50.3 }, docWith([polyline]), options);
    expect(result.kind).toBe("midpoint");
    expect(result.point.x).toBeCloseTo(0, 6);
    expect(result.point.y).toBeCloseTo(50, 6);
  });

  it("finds intersections beyond a 320-segment document cap", () => {
    const farLines: Entity[] = [];
    for (let i = 0; i < 400; i++) {
      const y = 10000 + i * 10;
      farLines.push({
        id: `far_${i}`,
        type: "line",
        layerId: "layer_0",
        start: { x: y, y },
        end: { x: y + 5, y: y + 5 },
      });
    }
    // Horizontal line y=20 crosses the circle centred at the origin (r=50)
    // at (sqrt(2100), 20) ~= (45.83, 20), a point that is not an endpoint,
    // midpoint, centre or quadrant candidate.
    const crossing: Entity[] = [
      {
        id: "cross_1",
        type: "line",
        layerId: "layer_0",
        start: { x: -100, y: 20 },
        end: { x: 100, y: 20 },
      },
      {
        id: "cross_2",
        type: "circle",
        layerId: "layer_0",
        center: { x: 0, y: 0 },
        radius: 50,
      },
    ];
    const targetX = Math.sqrt(2100);
    const result = snapPoint(
      { x: targetX, y: 20 },
      docWith([...farLines, ...crossing]),
      options,
    );
    expect(result.kind).toBe("intersection");
    expect(result.point.x).toBeCloseTo(targetX, 0);
    expect(result.point.y).toBeCloseTo(20, 0);
  });
});
