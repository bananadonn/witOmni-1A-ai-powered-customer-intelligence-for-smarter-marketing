"use client";

import { useState, useSyncExternalStore } from "react";
import { MCP_PATH } from "@/lib/mcp/path";

const noop = () => () => {};

/** The connector URL for this site, with a copy button. Built from the page's own address. */
export function McpUrl() {
  const url = useSyncExternalStore(noop, () => `${window.location.origin}${MCP_PATH}`, () => MCP_PATH);
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] py-1.5 pr-1.5 pl-3">
      <code className="min-w-0 flex-1 truncate text-xs text-primary">{url}</code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(url).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="shrink-0 rounded-md px-2 py-1 text-xs text-secondary hover:bg-white/5 hover:text-primary"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
