import { invoke } from "@tauri-apps/api/core";
import { ask, message } from "@tauri-apps/plugin-dialog";
import type {
  CadDocument,
  OpenFileResult,
  SaveFileResult,
} from "../types/cad";

export interface AppInfo {
  name: string;
  version: string;
  rustVersion?: string;
  platform: string;
  arch: string;
}

export type UnsavedChoice = "Save" | "Discard" | "Cancel";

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
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,.ocad,.ocad.json,application/json";
    const cleanup = () => {
      input.onchange = null;
      input.oncancel = null;
      input.remove();
    };
    input.oncancel = () => {
      cleanup();
      resolve(null);
    };
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        cleanup();
        resolve(null);
        return;
      }
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as CadDocument;
        if (
          !parsed ||
          !Array.isArray(parsed.entities) ||
          !Array.isArray(parsed.layers) ||
          !parsed.settings
        ) {
          throw new Error("Not a valid OpenCAD document.");
        }
        if (typeof parsed.settings.textHeight !== "number") {
          parsed.settings.textHeight = 10;
        }
        cleanup();
        resolve({ document: parsed, path: file.name });
      } catch (error) {
        cleanup();
        reject(
          new Error(
            `Could not open file: ${error instanceof Error ? error.message : String(error)}`,
          ),
        );
      }
    };
    input.click();
  });
}

function askUnsavedInBrowser(prompt: string): Promise<UnsavedChoice> {
  return new Promise((resolve) => {
    const previousFocus =
      typeof document !== "undefined" && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const overlay = document.createElement("div");
    overlay.setAttribute("role", "presentation");
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "rgba(0, 0, 0, 0.55)",
      zIndex: "10000",
    });

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "opencad-unsaved-title");
    dialog.setAttribute("aria-describedby", "opencad-unsaved-message");
    Object.assign(dialog.style, {
      background: "#1d2024",
      color: "#e6e9ee",
      border: "1px solid #3a414b",
      borderRadius: "10px",
      padding: "20px 22px",
      minWidth: "320px",
      maxWidth: "440px",
      boxShadow: "0 18px 48px rgba(0, 0, 0, 0.45)",
      fontFamily: "system-ui, sans-serif",
    });

    const title = document.createElement("h2");
    title.id = "opencad-unsaved-title";
    title.textContent = "Unsaved changes";
    Object.assign(title.style, { margin: "0 0 8px", fontSize: "16px", fontWeight: "600" });

    const body = document.createElement("p");
    body.id = "opencad-unsaved-message";
    body.textContent = prompt;
    Object.assign(body.style, { margin: "0 0 18px", fontSize: "14px", lineHeight: "1.5" });

    const actions = document.createElement("div");
    Object.assign(actions.style, { display: "flex", justifyContent: "flex-end", gap: "8px" });

    const buttons: Array<{ label: UnsavedChoice; primary?: boolean }> = [
      { label: "Cancel" },
      { label: "Discard" },
      { label: "Save", primary: true },
    ];
    let primaryButton: HTMLButtonElement | undefined;

    const finish = (choice: UnsavedChoice) => {
      document.removeEventListener("keydown", onKeyDown, true);
      overlay.remove();
      previousFocus?.focus?.();
      resolve(choice);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish("Cancel");
      }
    };

    for (const { label, primary } of buttons) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      Object.assign(button.style, {
        padding: "7px 14px",
        borderRadius: "6px",
        border: primary ? "1px solid #4b8fd3" : "1px solid #414954",
        background: primary ? "#2b6cb0" : "#2a2f36",
        color: "#f2f5f8",
        cursor: "pointer",
        fontSize: "13px",
      });
      button.addEventListener("click", () => finish(label));
      actions.appendChild(button);
      if (primary) primaryButton = button;
    }

    dialog.append(title, body, actions);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKeyDown, true);
    primaryButton?.focus();
  });
}

export const cadApi = {
  async appInfo(): Promise<AppInfo> {
    if (!isTauri) {
      return {
        name: "OpenCAD",
        version: __APP_VERSION__,
        platform: typeof navigator !== "undefined" ? navigator.platform : "web",
        arch: "web",
      };
    }
    return invoke<AppInfo>("app_info");
  },

  async saveDocument(
    document: CadDocument,
    saveAs = false,
  ): Promise<SaveFileResult | null> {
    if (!isTauri) return downloadJson(document);
    return invoke<SaveFileResult | null>("save_document", { document, saveAs });
  },

  async openDocument(): Promise<OpenFileResult | null> {
    if (!isTauri) return readBrowserFile();
    return invoke<OpenFileResult | null>("open_document");
  },

  async exportDocument(
    document: CadDocument,
    format: "dxf" | "svg",
  ): Promise<SaveFileResult | null> {
    if (!isTauri) {
      throw new Error("DXF and SVG export are available in the desktop app.");
    }
    return invoke<SaveFileResult | null>("export_document", { document, format });
  },

  async hasRecovery(): Promise<boolean> {
    if (!isTauri) return false;
    return invoke<boolean>("has_recovery");
  },

  async loadRecovery(): Promise<OpenFileResult | null> {
    if (!isTauri) return null;
    return invoke<OpenFileResult | null>("load_recovery");
  },

  async discardRecovery(): Promise<void> {
    if (!isTauri) return;
    await invoke<void>("discard_recovery");
  },

  async autosaveDocument(document: CadDocument): Promise<void> {
    if (!isTauri) return;
    await invoke<void>("autosave_document", { document });
  },

  async clearSavePath(): Promise<void> {
    if (!isTauri) return;
    await invoke<void>("clear_save_path");
  },

  async clearExportPaths(): Promise<void> {
    if (!isTauri) return;
    await invoke<void>("clear_export_paths");
  },

  async askUnsaved(action: string): Promise<UnsavedChoice> {
    const prompt = `You have unsaved changes. ${action}?`;
    if (!isTauri) return askUnsavedInBrowser(prompt);
    const choice: string = await message(prompt, {
      title: "Unsaved changes",
      kind: "warning",
      buttons: { yes: "Save", no: "Discard", cancel: "Cancel" },
    });
    if (choice === "Save") return "Save";
    if (choice === "Discard") return "Discard";
    return "Cancel";
  },

  async confirm(prompt: string, title: string): Promise<boolean> {
    if (!isTauri) {
      return typeof window !== "undefined"
        ? window.confirm(prompt)
        : false;
    }
    return ask(prompt, { title, kind: "warning" });
  },
};
