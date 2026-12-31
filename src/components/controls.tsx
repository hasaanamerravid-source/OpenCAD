import { createEffect, createSignal, type JSX } from "solid-js";
import { Icon, type IconName } from "./Icons";
import { formatNumber } from "../lib/geometry";

const DECIMAL_PATTERN = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

function parseStrictNumber(text: string): number | null {
  const trimmed = text.trim();
  // Reject ambiguous separators (for example "1,5") and non-decimal syntax
  // instead of silently stripping characters or coercing values.
  if (!DECIMAL_PATTERN.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export function IconButton(props: {
  name: IconName;
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  size?: number;
  class?: string;
}) {
  return (
    <button
      type="button"
      class={`icon-button ${props.active ? "active" : ""} ${props.class ?? ""}`}
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      disabled={props.disabled}
      onClick={() => props.onClick?.()}
    >
      <Icon name={props.name} size={props.size ?? 17} />
    </button>
  );
}

export function ToolButton(props: {
  name: IconName;
  label: string;
  shortcut?: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      class={`tool-button ${props.active ? "active" : ""}`}
      title={props.shortcut ? `${props.label} (${props.shortcut})` : props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      onClick={() => props.onClick?.()}
    >
      <Icon name={props.name} size={19} />
      <span>{props.label}</span>
    </button>
  );
}

export function ToggleButton(props: {
  name: IconName;
  label: string;
  shortcut?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class={`toggle-button ${props.active ? "active" : ""}`}
      title={props.shortcut ? `${props.label} (${props.shortcut})` : props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      onClick={props.onClick}
    >
      <Icon name={props.name} size={16} />
      <span>{props.label}</span>
    </button>
  );
}

export function NumberField(props: {
  label?: string;
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  digits?: number;
  disabled?: boolean;
}) {
  const digits = props.digits ?? 3;
  const [text, setText] = createSignal(formatNumber(props.value, digits));
  const [invalid, setInvalid] = createSignal(false);
  let inputRef: HTMLInputElement | undefined;
  let focusText = "";
  let committed = false;

  createEffect(() => {
    const external = formatNumber(props.value, digits);
    if (document.activeElement !== inputRef) {
      setText(external);
      setInvalid(false);
    }
  });

  function revert(): void {
    setText(formatNumber(props.value, digits));
    setInvalid(false);
  }

  function commit(): void {
    // Enter triggers commit() and then blur triggers it again; commit once.
    if (committed) return;
    const current = text();
    if (current === focusText) {
      revert();
      return;
    }
    const parsed = parseStrictNumber(current);
    if (parsed === null) {
      setText(formatNumber(props.value, digits));
      setInvalid(true);
      return;
    }
    let value = parsed;
    if (props.min !== undefined) value = Math.max(props.min, value);
    if (props.max !== undefined) value = Math.min(props.max, value);
    if (Math.abs(value - props.value) > 1e-12) {
      committed = true;
      props.onCommit(value);
    }
    setText(formatNumber(value, digits));
    setInvalid(false);
  }

  return (
    <label class={`field number-field ${props.disabled ? "disabled" : ""}`} classList={{ invalid: invalid() }}>
      {props.label && <span class="field-label">{props.label}</span>}
      <input
        ref={inputRef}
        type="text"
        inputmode="decimal"
        spellcheck={false}
        value={text()}
        disabled={props.disabled}
        aria-invalid={invalid() ? "true" : undefined}
        onFocus={() => {
          focusText = text();
          committed = false;
          setInvalid(false);
        }}
        onInput={(event) => {
          const next = event.currentTarget.value;
          setText(next);
          setInvalid(next.trim() !== "" && parseStrictNumber(next) === null);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            revert();
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

export function TextField(props: {
  label?: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
}) {
  const [text, setText] = createSignal(props.value);
  let inputRef: HTMLInputElement | HTMLTextAreaElement | undefined;
  let focusText = "";
  let committed = false;

  createEffect(() => {
    if (document.activeElement !== inputRef) setText(props.value);
  });

  function commit(): void {
    if (committed || text() === focusText) return;
    committed = true;
    props.onCommit(text());
  }

  function revert(): void {
    setText(focusText);
    committed = true;
  }

  return (
    <label class="field text-field">
      {props.label && <span class="field-label">{props.label}</span>}
      {props.multiline ? (
        <textarea
          ref={inputRef as HTMLTextAreaElement}
          rows={props.rows ?? 3}
          spellcheck={false}
          placeholder={props.placeholder}
          value={text()}
          onFocus={() => {
            focusText = text();
            committed = false;
          }}
          onInput={(event) => setText(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              commit();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              revert();
              event.currentTarget.blur();
            }
          }}
        />
      ) : (
        <input
          ref={inputRef as HTMLInputElement}
          type="text"
          spellcheck={false}
          placeholder={props.placeholder}
          value={text()}
          onFocus={() => {
            focusText = text();
            committed = false;
          }}
          onInput={(event) => setText(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              revert();
              event.currentTarget.blur();
            }
          }}
        />
      )}
    </label>
  );
}

export function SelectField(props: {
  label?: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <label class="field select-field">
      {props.label && <span class="field-label">{props.label}</span>}
      <span class="select-wrap">
        <select value={props.value} onChange={(event) => props.onChange(event.currentTarget.value)}>
          {props.options.map((option) => (
            <option value={option.value}>{option.label}</option>
          ))}
        </select>
        <Icon name="chevronDown" size={14} class="select-chevron" />
      </span>
    </label>
  );
}

export function Section(props: {
  title: string;
  icon?: IconName;
  children: JSX.Element;
  action?: JSX.Element;
}) {
  return (
    <section class="panel-section">
      <header class="panel-section-header">
        <h3>
          {props.icon && <Icon name={props.icon} size={15} />}
          {props.title}
        </h3>
        {props.action}
      </header>
      <div class="panel-section-body">{props.children}</div>
    </section>
  );
}
