import { describe, expect, it, vi } from "vitest";
import { cad } from "../cadStore";
import { cadApi } from "../../lib/api";
import { createDefaultDocument } from "../../lib/documentOps";

describe("open and recovery state", () => {
  it("marks recovered work dirty with no file path or saved key", () => {
    const recovered = createDefaultDocument("Recovered Drawing");
    cad.applyOpenResult({ path: "", document: recovered, importReport: null });
    expect(cad.filePath()).toBeNull();
    expect(cad.dirty()).toBe(true);
  });

  it("clears cached export targets whenever a document is opened", () => {
    const clear = vi.spyOn(cadApi, "clearExportPaths");
    cad.applyOpenResult({
      path: "/tmp/example.ocad.json",
      document: createDefaultDocument("Opened"),
      importReport: null,
    });
    expect(cad.filePath()).toBe("/tmp/example.ocad.json");
    expect(cad.dirty()).toBe(false);
    expect(clear).toHaveBeenCalled();
    clear.mockRestore();
  });

  it("clears the save path for imported DXF documents", () => {
    cad.applyOpenResult({
      path: "/tmp/imported.dxf",
      document: createDefaultDocument("Imported"),
      importReport: null,
    });
    expect(cad.filePath()).toBeNull();
  });
});
