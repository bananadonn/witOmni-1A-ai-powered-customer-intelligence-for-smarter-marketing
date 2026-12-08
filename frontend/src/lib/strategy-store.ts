// Shared strategies (005/007 Strategy tab, /strategies, MCP). One JSON file per
// strategy, so concurrent edits to different strategies never clash.
// Storage: Vercel Blob when the project has a Blob store linked (deployed), otherwise
// files under .data/strategies (local dev). Open to everyone, for the demo.
import "server-only";

import { del, get, list, put } from "@vercel/blob";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { SubjectKind } from "./assistant/insights";

export interface SavedStrategy {
  id: string;
  kind: SubjectKind;
  /** Segment or category slug. */
  slug: string;
  /** The whole strategy, as markdown. */
  body: string;
  createdAt: string;
  updatedAt: string;
  /** Numbers in an AI draft that weren't in the data; cleared once the doc is edited. */
  check?: string[];
  /** Who wrote it: "dashboard" or "mcp". */
  source?: "dashboard" | "mcp";
}

export const MAX_BODY = 20_000;
export const MAX_STRATEGIES = 500;

const PREFIX = "strategies/";
// Vercel links a Blob store with a read-write token, or with a store id + OIDC.
const onBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const LOCAL_DIR = path.join(process.cwd(), ".data", "strategies");
const ID_RE = /^[a-f0-9-]{36}$/;

export const isStrategyId = (id: string) => ID_RE.test(id);

async function readBlob(pathname: string): Promise<SavedStrategy | null> {
  const res = await get(pathname, { access: "private", useCache: false });
  if (!res || res.statusCode !== 200) return null;
  return JSON.parse(await new Response(res.stream).text()) as SavedStrategy;
}

export async function listStrategies(filter?: { kind?: SubjectKind; slug?: string }): Promise<SavedStrategy[]> {
  let all: SavedStrategy[];
  if (onBlob()) {
    const { blobs } = await list({ prefix: PREFIX, limit: 1000 });
    all = (await Promise.all(blobs.map((b) => readBlob(b.pathname).catch(() => null)))).filter(
      (s): s is SavedStrategy => s !== null,
    );
  } else {
    const files = await fs.readdir(LOCAL_DIR).catch(() => [] as string[]);
    all = (
      await Promise.all(
        files
          .filter((f) => f.endsWith(".json"))
          .map((f) =>
            fs
              .readFile(path.join(LOCAL_DIR, f), "utf8")
              .then((t) => JSON.parse(t) as SavedStrategy)
              .catch(() => null),
          ),
      )
    ).filter((s): s is SavedStrategy => s !== null);
  }
  return all
    .filter((s) => (!filter?.kind || s.kind === filter.kind) && (!filter?.slug || s.slug === filter.slug))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getStrategy(id: string): Promise<SavedStrategy | null> {
  if (!isStrategyId(id)) return null;
  if (onBlob()) return readBlob(`${PREFIX}${id}.json`).catch(() => null);
  return fs
    .readFile(path.join(LOCAL_DIR, `${id}.json`), "utf8")
    .then((t) => JSON.parse(t) as SavedStrategy)
    .catch(() => null);
}

export async function writeStrategy(s: SavedStrategy): Promise<void> {
  if (!isStrategyId(s.id)) throw new Error("Bad strategy id");
  const text = JSON.stringify(s);
  if (onBlob()) {
    await put(`${PREFIX}${s.id}.json`, text, {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
    });
    return;
  }
  await fs.mkdir(LOCAL_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_DIR, `${s.id}.json`), text, "utf8");
}

export async function deleteStrategy(id: string): Promise<void> {
  if (!isStrategyId(id)) return;
  if (onBlob()) {
    await del(`${PREFIX}${id}.json`);
    return;
  }
  await fs.rm(path.join(LOCAL_DIR, `${id}.json`), { force: true });
}
