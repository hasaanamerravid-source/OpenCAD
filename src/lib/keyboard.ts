export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable ||
    target.getAttribute("role") === "textbox"
  );
}

export function hasModifier(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey;
}

export function shortcutLabel(keys: string): string {
  const platform = typeof navigator !== "undefined" ? navigator.platform.toLowerCase() : "";
  const mac = platform.includes("mac");
  return keys.replace("Ctrl", mac ? "⌘" : "Ctrl");
}
