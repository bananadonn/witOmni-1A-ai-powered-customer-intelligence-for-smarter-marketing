import type { ReactNode } from "react";

/**
 * Line-by-line, Obsidian-flavoured markdown for strategy docs (005). Builds React
 * elements (never raw HTML), so pasted text can't inject markup.
 *
 * Lines: # headings, - / * / + and 1. list items, - [ ] / - [x] tasks, > quotes,
 * ``` code fences, --- rules, plain text. Inline: **bold**, *italic* / _italic_,
 * ~~strike~~, ==highlight==, `code`, [text](url), [[wiki links]], #tags.
 */

const INLINE =
  /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|==[^=]+==|\*[^*\s][^*]*\*|_[^_\s][^_]*_|\[\[[^\]]+\]\]|\[[^\]]+\]\([^)\s]+\)|(?<![\w/])#[A-Za-z][\w/-]*)/g;

function safeHref(url: string): string | null {
  return /^(https?:\/\/|\/|#|mailto:)/i.test(url) ? url : null;
}

export function inline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const t = m[0];
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const k = `${key}-${i++}`;
    if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.9em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith("**") || t.startsWith("__")) out.push(<strong key={k} className="font-semibold text-primary">{inline(t.slice(2, -2), k)}</strong>);
    else if (t.startsWith("~~")) out.push(<s key={k}>{inline(t.slice(2, -2), k)}</s>);
    else if (t.startsWith("==")) out.push(<mark key={k} className="rounded bg-signal/25 px-0.5 text-primary">{inline(t.slice(2, -2), k)}</mark>);
    else if (t.startsWith("[[")) {
      const [target, alias] = t.slice(2, -2).split("|");
      out.push(<span key={k} className="text-primary underline decoration-white/30 underline-offset-2">{alias ?? target}</span>);
    } else if (t.startsWith("[")) {
      const close = t.indexOf("](");
      const label = t.slice(1, close);
      const href = safeHref(t.slice(close + 2, -1));
      out.push(
        href ? (
          <a key={k} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="text-primary underline decoration-white/30 underline-offset-2 hover:decoration-white">
            {inline(label, k)}
          </a>
        ) : (
          label
        ),
      );
    } else if (t.startsWith("#")) out.push(<span key={k} className="rounded-full bg-white/10 px-1.5 py-0.5 text-xs text-secondary">{t}</span>);
    else out.push(<em key={k}>{inline(t.slice(1, -1), k)}</em>);
    last = at + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export type LineKind =
  | { type: "blank" }
  | { type: "fence" }
  | { type: "code"; text: string }
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "rule" }
  | { type: "quote"; text: string }
  | { type: "task"; indent: number; done: boolean; text: string }
  | { type: "bullet"; indent: number; text: string }
  | { type: "ordered"; indent: number; n: number; text: string }
  | { type: "text"; text: string };

/** What kind of line this is. `inCode` = the line sits between ``` fences. */
export function lineKind(line: string, inCode = false): LineKind {
  if (/^```/.test(line)) return { type: "fence" };
  if (inCode) return { type: "code", text: line };
  if (!line.trim()) return { type: "blank" };
  let m = /^(#{1,6})\s+(.*)$/.exec(line);
  if (m) return { type: "heading", level: Math.min(m[1].length, 3) as 1 | 2 | 3, text: m[2] };
  if (/^(-{3,}|\*{3,})\s*$/.test(line)) return { type: "rule" };
  m = /^>\s?(.*)$/.exec(line);
  if (m) return { type: "quote", text: m[1] };
  m = /^(\s*)[-*+]\s+\[( |x|X)\]\s?(.*)$/.exec(line);
  if (m) return { type: "task", indent: m[1].length, done: m[2] !== " ", text: m[3] };
  m = /^(\s*)[-*+]\s+(.*)$/.exec(line);
  if (m) return { type: "bullet", indent: m[1].length, text: m[2] };
  m = /^(\s*)(\d+)\.\s+(.*)$/.exec(line);
  if (m) return { type: "ordered", indent: m[1].length, n: Number(m[2]), text: m[3] };
  return { type: "text", text: line };
}

/** Which lines are inside ``` fences. */
export function codeFlags(lines: string[]): boolean[] {
  let inCode = false;
  return lines.map((l) => {
    if (/^```/.test(l)) {
      const was = inCode;
      inCode = !inCode;
      return was;
    }
    return inCode;
  });
}

/**
 * Text styling per line kind. The editor uses the same classes for the line being
 * edited, so a heading stays a heading while you type in it.
 */
export function lineClass(kind: LineKind): string {
  switch (kind.type) {
    case "heading":
      return [
        "mt-1 text-2xl font-semibold tracking-tight text-primary",
        "mt-4 text-lg font-semibold text-primary",
        "mt-3 text-base font-semibold text-primary",
      ][kind.level - 1];
    case "code":
    case "fence":
      return "font-mono text-xs text-secondary";
    default:
      return "text-sm leading-relaxed text-secondary";
  }
}

/** One rendered line. */
export function LineView({ kind, onToggleTask }: { kind: LineKind; onToggleTask?: () => void }) {
  const cls = lineClass(kind);
  const pad = (indent: number) => ({ paddingLeft: `${1.25 + indent * 0.5}rem` });
  switch (kind.type) {
    case "blank":
      return <div className="h-3" />;
    case "fence":
      return <div className={`${cls} text-muted`}>```</div>;
    case "code":
      return <pre className={`${cls} whitespace-pre-wrap rounded bg-black/30 px-2`}>{kind.text || " "}</pre>;
    case "heading": {
      const Tag = (["h2", "h3", "h4"] as const)[kind.level - 1];
      return <Tag className={cls}>{inline(kind.text)}</Tag>;
    }
    case "rule":
      return <hr className="my-2 border-white/10" />;
    case "quote":
      return <div className={`${cls} border-l-2 border-white/20 pl-3 italic`}>{inline(kind.text)}</div>;
    case "task":
      return (
        <div className={`${cls} relative`} style={pad(kind.indent)}>
          <input
            type="checkbox"
            checked={kind.done}
            onChange={() => onToggleTask?.()}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-1 accent-white"
            style={{ left: `${kind.indent * 0.5}rem` }}
            aria-label={kind.text || "Task"}
          />
          <span className={kind.done ? "text-muted line-through" : ""}>{inline(kind.text)}</span>
        </div>
      );
    case "bullet":
    case "ordered":
      return (
        <div className={`${cls} relative`} style={pad(kind.indent)}>
          <span aria-hidden className="absolute text-muted" style={{ left: `${kind.indent * 0.5}rem` }}>
            {kind.type === "bullet" ? "•" : `${kind.n}.`}
          </span>
          {inline(kind.text)}
        </div>
      );
    default:
      return <p className={`${cls} whitespace-pre-wrap`}>{inline(kind.text)}</p>;
  }
}
