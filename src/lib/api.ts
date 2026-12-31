import { invoke } from "@tauri-apps/api/core";
import type { CadDocument, OpenFileResult, SaveFileResult } from "../types/cad";

export interface AppInfo {
  name: string;
  version: string;
  rustVersion?: string;
  platform: string;
  arch: string;
}

export const isTauri =
  typeof window !== "undefined" &&
  ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);

function downloadJson(cadDocument: CadDocument): SaveFileResult {
  const blob = new Blob([JSON.stringify(cadDocument, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const fileName = `${cadDocument.name.replace(/[^\w.-]+/g, "_")}.ocad.json`;
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
  return { path: fileName };
}

function readBrowserFile(): Promise<OpenFileResult | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,.ocad,.ocad.json,application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        const text = await file.text();
        const document = JSON.parse(text) as CadDocument;
        resolve({ document, path: file.name });
      } catch (error) {
        window.alert(`Could not open file: ${String(error)}`);
        resolve(null);
      }
    };
    input.click();
  });
}

export const cadApi = {
  async appInfo(): Promise<AppInfo> {
    if (!isTauri) {
      return {
        name: "OpenCAD Web Preview",
        version: "0.1.0-browser",
        platform: navigator.platform,
        arch: "web",
      };
    }
    return invoke<AppInfo>("app_info");
  },

  async saveDocument(
    document: CadDocument,
    path?: string | null,
  ): Promise<SaveFileResult | null> {
    if (!isTauri) return downloadJson(document);
    return invoke<SaveFileResult | null>("save_document", {
      document,
      path: path ?? null,
    });
  },

  async openDocument(): Promise<OpenFileResult | null> {
    if (!isTauri) return readBrowserFile();
    return invoke<OpenFileResult | null>("open_document");
  },

  async exportDocument(
    document: CadDocument,
    format: "dxf" | "svg",
    path?: string | null,
  ): Promise<SaveFileResult | null> {
    if (!isTauri) {
      // The browser preview can still save the native JSON document.
      return downloadJson(document);
    }
    return invoke<SaveFileResult | null>("export_document", {
      document,
      format,
      path: path ?? null,
    });
  },
};
