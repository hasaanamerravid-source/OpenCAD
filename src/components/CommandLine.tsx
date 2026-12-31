import { createEffect, createSignal, For } from "solid-js";
import { cad } from "../stores/cadStore";
import { Icon } from "./Icons";

function promptText(): string {
  const tool = cad.activeTool();
  const draft = cad.draft();
  switch (tool) {
    case "line":
      return draft?.points.length ? "LINE: next point" : "LINE: first point";
    case "polyline":
      return draft?.points.length ? "PLINE: next point / Enter finish" : "PLINE: first point";
    case "rectangle":
      return draft?.points.length ? "RECT: opposite corner" : "RECT: first corner";
    case "circle":
      return draft?.points.length ? "CIRCLE: radius point" : "CIRCLE: center";
    case "arc":
      if (!draft?.points.length) return "ARC: start point";
      if (draft.points.length === 1) return "ARC: through point";
      return "ARC: end point";
    case "text":
      return "TEXT: insertion point";
    case "dimension":
      if (!draft?.points.length) return "DIM: first extension origin";
      if (draft.points.length === 1) return "DIM: second extension origin";
      return "DIM: dimension line location";
    case "erase":
      return "ERASE: select object";
    case "pan":
      return "PAN: drag";
    default:
      return "Command";
  }
}

export function CommandLine() {
  const [value, setValue] = createSignal("");
  const [history, setHistory] = createSignal<string[]>([]);
  const [historyIndex, setHistoryIndex] = createSignal(-1);
  let inputRef: HTMLInputElement | undefined;
  let logRef: HTMLDivElement | undefined;

  createEffect(() => {
    cad.messages().length;
    if (logRef) logRef.scrollTop = logRef.scrollHeight;
  });

  async function submit(event?: Event): Promise<void> {
    event?.preventDefault();
    const command = value();
    if (!command.trim()) return;
    setHistory((current) => [...current, command].slice(-100));
    setHistoryIndex(-1);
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
              <span class="message-time">
                {new Date(message.time).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                  hour12: false,
                })}
              </span>
              <span class="message-prefix">
                <Icon
                  name={
                    message.kind === "command"
                      ? "command"
                      : message.kind === "error"
                        ? "close"
                        : message.kind === "success"
                          ? "check"
                          : "info"
                  }
                  size={11}
                />
              </span>
              <span class="message-text">{message.text}</span>
            </div>
          )}
        </For>
      </div>

      <form class="command-input-row" onSubmit={submit}>
        <span class="command-prompt">{promptText()}</span>
        <Icon name="command" size={16} class="command-icon" />
        <input
          ref={inputRef}
          type="text"
          class="command-input"
          value={value()}
          spellcheck={false}
          autocomplete="off"
          placeholder="Type command, alias, or x,y coordinate — HELP for all commands"
          aria-label="Command input"
          onInput={(event) => setValue(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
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
        <button class="btn small primary command-run" type="submit">
          Run
        </button>
      </form>
    </section>
  );
}
