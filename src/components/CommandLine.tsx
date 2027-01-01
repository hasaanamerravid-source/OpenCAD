import { createEffect, createSignal, For, onCleanup, onMount } from "solid-js";
import { cad } from "../stores/cadStore";

type RotationState = {
  awaitingBasePoint?: boolean;
  needsBasePoint?: boolean;
  step?: string;
  phase?: string;
  command?: string;
  basePoint?: unknown;
};

type CadCommandApi = {
  aboutOpen?: () => boolean;
  focusCommandLine?: () => void;
  registerCommandInput?: (focus: () => void) => void | (() => void);
  registerCommandTarget?: (element: HTMLInputElement | null) => void;
  setCommandInput?: (element: HTMLInputElement | null) => void;
  setCommandTarget?: (element: HTMLInputElement | null) => void;
  rotationState?: () => RotationState | string | null;
  rotateState?: () => RotationState | string | null;
  rotationDraft?: () => RotationState | string | null;
  commandState?: () => RotationState | string | null;
  activeCommand?: () => RotationState | string | null;
};

const commandApi = cad as unknown as CadCommandApi;

function rotateBasePointActive(): boolean {
  const getters = [
    commandApi.rotationState,
    commandApi.rotateState,
    commandApi.rotationDraft,
    commandApi.commandState,
    commandApi.activeCommand,
  ];
  for (const getter of getters) {
    if (typeof getter !== "function") continue;
    let state: RotationState | string | null | undefined;
    try {
      state = getter();
    } catch {
      continue;
    }
    if (!state) continue;
    if (typeof state === "string") {
      if (/base\s*point/i.test(state)) return true;
      continue;
    }
    if (state.awaitingBasePoint || state.needsBasePoint) return true;
    if (state.step === "basePoint" || state.phase === "basePoint") return true;
    if (
      typeof state.command === "string" &&
      state.command.toUpperCase().startsWith("ROTATE") &&
      state.basePoint === undefined
    ) {
      return true;
    }
  }
  return false;
}

function promptText(): string {
  if (rotateBasePointActive()) return "Specify base point:";
  const tool = cad.activeTool();
  const draft = cad.draft();
  switch (tool) {
    case "line":
      return draft?.points.length
        ? "Specify next point or [Undo]:"
        : "Specify first point:";
    case "polyline":
      return draft?.points.length
        ? "Specify next point or [Close/Undo]:"
        : "Specify start point:";
    case "rectangle":
      return draft?.points.length
        ? "Specify other corner point:"
        : "Specify first corner point:";
    case "circle":
      return draft?.points.length
        ? "Specify radius of circle:"
        : "Specify center point for circle:";
    case "arc":
      if (!draft?.points.length) return "Specify start point of arc:";
      if (draft.points.length === 1) return "Specify second point of arc:";
      return "Specify end point of arc:";
    case "text":
      return "Specify insertion point:";
    case "dimension":
      if (!draft?.points.length) return "Specify first extension line origin:";
      if (draft.points.length === 1) return "Specify second extension line origin:";
      return "Specify dimension line location:";
    case "erase":
      return "Select object:";
    case "pan":
      return "Drag to pan. Press Esc to exit:";
    default:
      return "Command:";
  }
}

export function CommandLine() {
  const [history, setHistory] = createSignal<string[]>([]);
  const [historyIndex, setHistoryIndex] = createSignal(-1);
  const value = cad.commandDraft;
  const setValue = cad.setCommandDraft;
  let inputRef: HTMLInputElement | undefined;
  let logRef: HTMLDivElement | undefined;

  createEffect(() => {
    cad.messages().length;
    if (logRef) logRef.scrollTop = logRef.scrollHeight;
  });

  onMount(() => {
    // Register the input so the global key handler can focus it. We do not
    // steal focus on canvas click: that would break Delete and space-pan.
    commandApi.registerCommandTarget?.(inputRef ?? null);
    onCleanup(() => {
      commandApi.registerCommandTarget?.(null);
    });
  });

  async function submit(event?: Event): Promise<void> {
    event?.preventDefault();
    const command = value();
    if (command.trim()) {
      setHistory((current) => [...current, command].slice(-100));
      setHistoryIndex(-1);
    }
    setValue("");
    await cad.executeCommand(command);
    inputRef?.focus();
  }

  function recall(direction: -1 | 1): void {
    const items = history();
    if (!items.length) return;
    let index = historyIndex();
    if (index === -1) index = direction === -1 ? items.length - 1 : -1;
    else index += direction;
    if (index < 0) index = 0;
    if (index >= items.length) {
      setHistoryIndex(-1);
      setValue("");
      return;
    }
    setHistoryIndex(index);
    setValue(items[index]);
  }

  return (
    <section class="command-line" aria-label="Command line">
      <div class="command-log" ref={logRef} role="log" aria-live="polite">
        <For each={cad.messages()}>
          {(message) => (
            <div class={`command-message ${message.kind}`}>
              <span class="message-text">{message.text}</span>
            </div>
          )}
        </For>
      </div>

      <form class="command-input-row" onSubmit={submit}>
        <span class="command-prompt">{promptText()}</span>
        <input
          ref={inputRef}
          id="command-input"
          data-command-input="true"
          type="text"
          class="command-input"
          value={value()}
          spellcheck={false}
          autocomplete="off"
          placeholder="Type a command"
          aria-label="Command input"
          onInput={(event) => setValue(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            } else if (event.key === " " && value().trim() === "") {
              // Space acts as Enter on an empty command line (repeat/finish).
              event.preventDefault();
              void submit();
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              recall(-1);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              recall(1);
            } else if (event.key === "Escape") {
              if (value()) setValue("");
              else cad.escapeCommand();
            }
          }}
        />
      </form>
    </section>
  );
}
