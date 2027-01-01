import { describe, expect, it } from "vitest";
import { cad } from "../cadStore";

describe("document dirty tracking", () => {
  it("marks the document dirty when TEXTHEIGHT changes and clean again on undo", async () => {
    expect(cad.dirty()).toBe(false);
    await cad.executeCommand("TEXTHEIGHT 24");
    expect(cad.doc().settings.textHeight).toBe(24);
    expect(cad.dirty()).toBe(true);
    cad.undo();
    expect(cad.doc().settings.textHeight).toBe(10);
    expect(cad.dirty()).toBe(false);
  });
});
