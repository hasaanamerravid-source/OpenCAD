import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cad } from "../cadStore";
import { cadApi } from "../../lib/api";
import { createDefaultDocument } from "../../lib/documentOps";

function resetClean(): void {
  cad.applyOpenResult({
    path: "/tmp/start.ocad.json",
    document: createDefaultDocument("Start"),
    importReport: null,
  });
}

let closeSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetClean();
  closeSpy = vi.fn();
  vi.stubGlobal("window", { close: closeSpy });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("desktop save/open/recovery workflow", () => {
  it("saves dirty work, clears dirty state and discards the recovery copy", async () => {
    cad.setTool("line");
    cad.submitPoint({ x: 0, y: 0 }, true);
    cad.submitPoint({ x: 10, y: 0 }, true);
    expect(cad.dirty()).toBe(true);

    const save = vi.spyOn(cadApi, "saveDocument").mockResolvedValue({ path: "/tmp/out.ocad.json" });
    const discard = vi.spyOn(cadApi, "discardRecovery").mockResolvedValue();
    const saved = await cad.saveDrawing(false);
    expect(saved).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    expect(cad.filePath()).toBe("/tmp/out.ocad.json");
    expect(cad.dirty()).toBe(false);
    expect(discard).toHaveBeenCalled();
  });

  it("keeps recovered work dirty until it is explicitly saved", async () => {
    cad.applyOpenResult({
      path: "",
      document: createDefaultDocument("Recovered"),
      importReport: null,
    });
    expect(cad.filePath()).toBeNull();
    expect(cad.dirty()).toBe(true);

    const save = vi.spyOn(cadApi, "saveDocument").mockResolvedValue({ path: "/tmp/recovered.ocad.json" });
    vi.spyOn(cadApi, "discardRecovery").mockResolvedValue();
    await cad.saveDrawing(false);
    expect(save).toHaveBeenCalledTimes(1);
    expect(cad.dirty()).toBe(false);
  });

  it("clears cached save and export targets when creating a new drawing", async () => {
    const clearSave = vi.spyOn(cadApi, "clearSavePath").mockResolvedValue();
    const clearExport = vi.spyOn(cadApi, "clearExportPaths").mockResolvedValue();
    await cad.newDrawing();
    expect(clearSave).toHaveBeenCalled();
    expect(clearExport).toHaveBeenCalled();
  });
});

describe("window close flow", () => {
  it("closes a clean window", async () => {
    await cad.closeWindow();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it("does not close when the user cancels the unsaved-changes prompt", async () => {
    cad.renameDocument("Unsaved");
    expect(cad.dirty()).toBe(true);
    vi.spyOn(cadApi, "askUnsaved").mockResolvedValue("Cancel");
    await cad.closeWindow();
    expect(closeSpy).not.toHaveBeenCalled();
  });

  it("closes after the user chooses Discard", async () => {
    cad.renameDocument("Unsaved");
    vi.spyOn(cadApi, "askUnsaved").mockResolvedValue("Discard");
    vi.spyOn(cadApi, "discardRecovery").mockResolvedValue();
    await cad.closeWindow();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
