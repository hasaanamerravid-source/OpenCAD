import { beforeEach, describe, expect, it } from "vitest";
import { cad } from "../cadStore";
import type { LineEntity, PolylineEntity } from "../../types/cad";

function lastText(): string {
  const messages = cad.messages();
  return messages.length ? messages[messages.length - 1].text : "";
}

function submit(point: { x: number; y: number }): void {
  cad.submitPoint({ ...point }, true);
}

/** Draws a line from (0,0) to (5,0) and returns it. */
function drawLine(): LineEntity {
  void cad.executeCommand("L");
  submit({ x: 0, y: 0 });
  submit({ x: 5, y: 0 });
  const line = cad.doc().entities.find((entity) => entity.type === "line") as LineEntity;
  if (!line) throw new Error("line was not created");
  return line;
}

beforeEach(() => {
  // Cancel any active draft/tool, then wipe the document so tests are
  // independent despite the store being a module-level singleton.
  cad.escapeCommand();
  cad.escapeCommand();
  const ids = cad.doc().entities.map((entity) => entity.id);
  if (ids.length) cad.deleteEntitiesByIds(ids);
  cad.setSelection([]);
});

describe("command aliases match whole tokens", () => {
  it("rejects partial matches like PLX", async () => {
    await cad.executeCommand("PLX");
    expect(lastText()).toContain("Unknown command: PLX");
  });

  it("maps whole aliases to the right tool", async () => {
    await cad.executeCommand("PL");
    expect(cad.activeTool()).toBe("polyline");
    await cad.executeCommand("REC");
    expect(cad.activeTool()).toBe("rectangle");
    await cad.executeCommand("RECT");
    expect(cad.activeTool()).toBe("rectangle");
    await cad.executeCommand("PLINE");
    expect(cad.activeTool()).toBe("polyline");
  });
});

describe("polyline draft controls", () => {
  it("supports U to drop the last vertex and C to close", async () => {
    await cad.executeCommand("PL");
    submit({ x: 0, y: 0 });
    submit({ x: 4, y: 0 });
    submit({ x: 4, y: 3 });
    submit({ x: 0, y: 3 });
    expect(cad.draft()?.points.length).toBe(4);
    await cad.executeCommand("U");
    expect(cad.draft()?.points.length).toBe(3);
    expect(lastText()).toContain("Last polyline vertex removed.");
    await cad.executeCommand("C");
    const doc = cad.doc();
    expect(doc.entities.length).toBe(1);
    const entity = doc.entities[0] as PolylineEntity;
    expect(entity.type).toBe("polyline");
    expect(entity.closed).toBe(true);
  });

  it("empty command finishes an open polyline", async () => {
    await cad.executeCommand("PL");
    submit({ x: 0, y: 0 });
    submit({ x: 4, y: 0 });
    submit({ x: 4, y: 3 });
    await cad.executeCommand("");
    const doc = cad.doc();
    expect(doc.entities.length).toBe(1);
    const entity = doc.entities[0] as PolylineEntity;
    expect(entity.type).toBe("polyline");
    expect(entity.closed).toBe(false);
  });
});

describe("empty Enter repeats the last command", () => {
  it("re-runs the last named command when there is no draft", async () => {
    await cad.executeCommand("C");
    expect(cad.activeTool()).toBe("circle");
    cad.escapeCommand();
    expect(cad.activeTool()).toBe("select");
    await cad.executeCommand("");
    expect(cad.activeTool()).toBe("circle");
  });
});

describe("help dialog navigation", () => {
  it("switches page and opens the matching dialog atomically", () => {
    cad.setHelpPage("shortcuts");
    expect(cad.helpPage()).toBe("shortcuts");
    expect(cad.showHelp()).toBe(true);
    expect(cad.aboutOpen()).toBe(false);

    cad.setHelpPage("about");
    expect(cad.helpPage()).toBe("about");
    expect(cad.aboutOpen()).toBe(true);

    cad.setHelpPage("commands");
    expect(cad.helpPage()).toBe("commands");
    expect(cad.showHelp()).toBe(true);
    expect(cad.aboutOpen()).toBe(false);
  });

  it("setShowHelp(true) resets to the commands page (generic F1 entry)", () => {
    cad.setHelpPage("shortcuts");
    cad.setShowHelp(true);
    expect(cad.helpPage()).toBe("commands");
  });
});

describe("MOVE with @dx,dy", () => {
  it("moves the selection by the given displacement", async () => {
    const line = drawLine();
    cad.setSelection([line.id]);
    await cad.executeCommand("MOVE @5,5");
    const moved = cad.doc().entities[0] as LineEntity;
    expect(moved.start.x).toBeCloseTo(5, 5);
    expect(moved.start.y).toBeCloseTo(5, 5);
    expect(moved.end.x).toBeCloseTo(10, 5);
    expect(moved.end.y).toBeCloseTo(5, 5);
  });
});

describe("ROTATE", () => {
  it("accepts a base point token (full turn keeps geometry)", async () => {
    const line = drawLine();
    cad.setSelection([line.id]);
    await cad.executeCommand("ROTATE 360 1,1");
    const rotated = cad.doc().entities[0] as LineEntity;
    expect(rotated.start.x).toBeCloseTo(line.start.x, 5);
    expect(rotated.start.y).toBeCloseTo(line.start.y, 5);
    expect(rotated.end.x).toBeCloseTo(line.end.x, 5);
    expect(rotated.end.y).toBeCloseTo(line.end.y, 5);
  });

  it("rotates copies when COPY is given", async () => {
    const line = drawLine();
    cad.setSelection([line.id]);
    await cad.executeCommand("ROTATE 45 COPY");
    const entities = cad.doc().entities;
    expect(entities.length).toBe(2);
    const starts = entities
      .filter((entity) => entity.type === "line")
      .map((entity) => {
        const e = entity as LineEntity;
        return `${e.start.x.toFixed(4)},${e.start.y.toFixed(4)}`;
      });
    expect(new Set(starts).size).toBeGreaterThan(1);
  });
});

describe("precision constraints and dead commands", () => {
  it("applies ortho to grid-snapped drafting points", () => {
    const original = cad.doc().settings;
    cad.setTool("line");
    submit({ x: 0, y: 0 });
    cad.setSettingValue("snapEnabled", true);
    cad.setSettingValue("snapSpacing", 5);
    cad.setSettingValue("objectSnapEnabled", false);
    cad.setSettingValue("orthoEnabled", true);
    const point = cad.updatePointer({ x: 10.2, y: 4.2 });
    expect(point.x).toBeCloseTo(10, 6);
    expect(point.y).toBeCloseTo(0, 6);
    cad.escapeCommand();
    cad.escapeCommand();
    cad.setSettingValue("snapEnabled", original.snapEnabled);
    cad.setSettingValue("snapSpacing", original.snapSpacing);
    cad.setSettingValue("objectSnapEnabled", original.objectSnapEnabled);
    cad.setSettingValue("orthoEnabled", original.orthoEnabled);
  });

  it("resolves drag and grip points through snap and ortho", () => {
    const original = cad.doc().settings;
    cad.setSettingValue("snapEnabled", true);
    cad.setSettingValue("snapSpacing", 5);
    cad.setSettingValue("objectSnapEnabled", false);
    cad.setSettingValue("orthoEnabled", true);
    const snapped = cad.resolveDragPoint({ x: 10.2, y: 4.2 });
    expect(snapped.x).toBeCloseTo(10, 6);
    expect(snapped.y).toBeCloseTo(5, 6);
    const constrained = cad.resolveDragPoint({ x: 10.2, y: 4.2 }, { x: 0, y: 0 });
    expect(constrained.x).toBeCloseTo(10, 6);
    expect(constrained.y).toBeCloseTo(0, 6);
    cad.setSettingValue("snapEnabled", original.snapEnabled);
    cad.setSettingValue("snapSpacing", original.snapSpacing);
    cad.setSettingValue("objectSnapEnabled", original.objectSnapEnabled);
    cad.setSettingValue("orthoEnabled", original.orthoEnabled);
  });

  it("does not advertise POLAR or LINEWEIGHTS commands that are not implemented", async () => {
    await cad.executeCommand("POLAR");
    expect(lastText()).toContain("Unknown command: POLAR");
    await cad.executeCommand("LINEWEIGHTS");
    expect(lastText()).toContain("Unknown command: LINEWEIGHTS");
  });
});

describe("undo preserves view settings", () => {
  it("keeps grid/snap toggles made after a geometry edit when undoing", () => {
    const line = drawLine();
    const beforeToggle = cad.doc().settings.gridEnabled;
    cad.toggleSetting("gridEnabled");
    const afterToggle = cad.doc().settings.gridEnabled;
    expect(afterToggle).toBe(!beforeToggle);
    cad.undo();
    expect(cad.doc().entities.some((entity) => entity.id === line.id)).toBe(false);
    expect(cad.doc().settings.gridEnabled).toBe(afterToggle);
    cad.toggleSetting("gridEnabled");
  });
});
