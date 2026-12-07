"use client";

import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { codeFlags, lineClass, lineKind, LineView } from "./markdown";

/**
 * Obsidian-style live preview for one markdown doc (005, Strategy tab).
 * Every line is shown rendered, except the one being edited, which shows its
 * markdown in the same style (a heading stays a heading, with its # visible).
 * Enter / Backspace / ↑ ↓ work across lines. Saves when focus leaves the doc.
 */
export function DocEditor({
  body,
  onSave,
  startEditing = false,
}: {
  body: string;
  onSave: (body: string) => void;
  startEditing?: boolean;
}) {
  const [lines, setLines] = useState(() => body.split("\n"));
  const [active, setActive] = useState<number | null>(startEditing ? 0 : null);
  // Where to put the caret in the active line when it opens (null = end).
  const caret = useRef<number | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);

  const flags = codeFlags(lines);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el || active === null) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    el.focus();
    const at = caret.current ?? el.value.length;
    el.setSelectionRange(at, at);
    caret.current = null;
  }, [active]);

  const commit = (next: string[]) => {
    const text = next.join("\n");
    if (text !== body) onSave(text);
  };

  const open = (i: number, at: number | null = null) => {
    caret.current = at;
    setActive(i);
  };

  /** Toggle "[ ]" ↔ "[x]" on line i and save straight away. */
  const toggleTask = (i: number) => {
    const next = [...lines];
    next[i] = next[i].replace(/\[( |x|X)\]/, (m) => (m === "[ ]" ? "[x]" : "[ ]"));
    setLines(next);
    commit(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>, i: number) => {
    const el = e.currentTarget;
    const value = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;

    if (e.key === "Escape") {
      el.blur();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const kind = lineKind(value, flags[i]);
      // Lists and tasks continue on the next line; an empty item ends the list.
      let prefix = "";
      if (kind.type === "task" || kind.type === "bullet" || kind.type === "ordered") {
        if (!kind.text.trim()) {
          const next = [...lines];
          next[i] = "";
          setLines(next);
          return;
        }
        const indent = " ".repeat(kind.indent);
        prefix = kind.type === "task" ? `${indent}- [ ] ` : kind.type === "bullet" ? `${indent}- ` : `${indent}${kind.n + 1}. `;
      }
      const next = [...lines];
      next.splice(i, 1, value.slice(0, start), prefix + value.slice(end));
      setLines(next);
      open(i + 1, prefix.length);
      return;
    }
    if (e.key === "Backspace" && start === 0 && end === 0 && i > 0) {
      e.preventDefault();
      const next = [...lines];
      const joinAt = next[i - 1].length;
      next.splice(i - 1, 2, next[i - 1] + value);
      setLines(next);
      open(i - 1, joinAt);
      return;
    }
    if (e.key === "ArrowUp" && i > 0 && !value.slice(0, start).includes("\n") && el.selectionStart === 0) {
      e.preventDefault();
      open(i - 1);
      return;
    }
    if (e.key === "ArrowDown" && i < lines.length - 1 && start === value.length) {
      e.preventDefault();
      open(i + 1, 0);
    }
  };

  return (
    <div
      ref={root}
      onBlur={(e) => {
        // Save only when focus leaves the doc, not when moving between its lines.
        if (root.current?.contains(e.relatedTarget as Node | null)) return;
        setActive(null);
        commit(lines);
      }}
      className="min-h-24"
    >
      {lines.map((line, i) => {
        const kind = lineKind(line, flags[i]);
        if (i === active)
          return (
            <textarea
              key={i}
              ref={input}
              rows={1}
              value={line}
              aria-label="Edit line"
              spellCheck
              onChange={(e) => {
                const next = [...lines];
                // Pasted text with newlines becomes several lines.
                next.splice(i, 1, ...e.target.value.split("\n"));
                setLines(next);
                e.target.style.height = "auto";
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`block w-full resize-none overflow-hidden bg-transparent text-primary outline-none ${lineClass(kind)}`}
            />
          );
        return (
          <div
            key={i}
            onMouseDown={(e) => {
              // Links and checkboxes keep working; anywhere else edits this line.
              if ((e.target as HTMLElement).closest("a, input")) return;
              e.preventDefault();
              open(i);
            }}
            className="cursor-text rounded transition-colors hover:bg-white/[0.02]"
          >
            <LineView kind={kind} onToggleTask={() => toggleTask(i)} />
          </div>
        );
      })}
      {/* Click below the last line to keep writing. */}
      <div
        aria-hidden
        onMouseDown={(e) => {
          e.preventDefault();
          if (lines[lines.length - 1].trim()) {
            setLines([...lines, ""]);
            open(lines.length);
          } else open(lines.length - 1);
        }}
        className="h-10 cursor-text"
      />
    </div>
  );
}
