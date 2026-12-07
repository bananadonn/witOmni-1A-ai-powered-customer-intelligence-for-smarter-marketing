// OAuth for the MCP connector (spec 010 §5).
// This server is only an OAuth *resource server*: a hosted identity provider
// signs users in and issues access tokens; we check them here. Tokens are only
// ever read from the Authorization header, never from the URL.
import "server-only";

import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload } from "jose";

import { MCP_PATH } from "./path";

export { MCP_PATH };
export const SCOPE = process.env.MCP_AUTH_SCOPE ?? "witomni:read";

export interface McpAuthConfig {
  /** The identity provider's issuer URL (its authorization server). */
  issuer: string;
  /** Expected `aud` claim. Defaults to this server's resource URL. */
  audience?: string;
  /** Public URL of this MCP endpoint, e.g. https://example.vercel.app/api/mcp. */
  resource: string;
}

/** Null when the connector isn't configured: the endpoint then stays off (404). */
export function authConfig(origin: string): McpAuthConfig | null {
  const issuer = process.env.MCP_AUTH_ISSUER?.replace(/\/$/, "");
  if (!issuer) return null;
  const base = (process.env.MCP_PUBLIC_URL ?? origin).replace(/\/$/, "");
  return {
    issuer,
    audience: process.env.MCP_AUTH_AUDIENCE || undefined,
    resource: `${base}${MCP_PATH}`,
  };
}

/** RFC 9728 Protected Resource Metadata: tells clients where to sign in. */
export function resourceMetadata(cfg: McpAuthConfig) {
  return {
    resource: cfg.resource,
    authorization_servers: [cfg.issuer],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Witomni customer intelligence",
  };
}

export function metadataUrl(cfg: McpAuthConfig) {
  const u = new URL(cfg.resource);
  return `${u.origin}/.well-known/oauth-protected-resource${u.pathname}`;
}

// The provider's signing keys, found through its published metadata (cached per instance).
let jwks: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | null = null;

async function keysFor(issuer: string) {
  if (jwks?.issuer === issuer) return jwks.keys;
  let jwksUri: string | undefined;
  for (const path of ["/.well-known/oauth-authorization-server", "/.well-known/openid-configuration"]) {
    const res = await fetch(`${issuer}${path}`, { cache: "no-store" }).catch(() => null);
    if (res?.ok) {
      jwksUri = (await res.json()).jwks_uri;
      if (jwksUri) break;
    }
  }
  if (!jwksUri) throw new Error(`No jwks_uri published by ${issuer}`);
  jwks = { issuer, keys: createRemoteJWKSet(new URL(jwksUri)) };
  return jwks.keys;
}

export type AuthResult =
  | { ok: true; info: AuthInfo }
  | { ok: false; status: 401 | 403; error: "invalid_token" | "insufficient_scope"; description: string };

function scopesOf(p: JWTPayload): string[] {
  const raw = (p.scope ?? p.scp ?? p.permissions) as unknown;
  if (Array.isArray(raw)) return raw.map(String);
  return typeof raw === "string" ? raw.split(" ").filter(Boolean) : [];
}

/** Checks the bearer token's signature, issuer, audience, expiry and scope. */
export async function verifyRequest(req: Request, cfg: McpAuthConfig): Promise<AuthResult> {
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (!m) return { ok: false, status: 401, error: "invalid_token", description: "Sign in to use this connector." };
  const token = m[1].trim();
  try {
    const { payload } = await jwtVerify(token, await keysFor(cfg.issuer), {
      issuer: [cfg.issuer, `${cfg.issuer}/`],
      audience: cfg.audience ?? cfg.resource,
    });
    const scopes = scopesOf(payload);
    // Providers that don't issue scopes rely on their own allowlist; enforce ours when scopes are present.
    if (scopes.length && !scopes.includes(SCOPE))
      return { ok: false, status: 403, error: "insufficient_scope", description: `Needs the ${SCOPE} scope.` };
    return {
      ok: true,
      info: {
        token,
        clientId: String(payload.client_id ?? payload.azp ?? ""),
        scopes,
        expiresAt: payload.exp,
        extra: { sub: payload.sub },
      },
    };
  } catch (err) {
    const description =
      err instanceof errors.JWTExpired ? "Token expired." : err instanceof errors.JOSEError ? "Invalid token." : "Couldn't check the token.";
    if (!(err instanceof errors.JOSEError)) console.error("[mcp auth]", err);
    return { ok: false, status: 401, error: "invalid_token", description };
  }
}

/** The 401/403 response, pointing the client at our resource metadata (MCP auth spec). */
export function authError(cfg: McpAuthConfig, r: Extract<AuthResult, { ok: false }>) {
  const challenge = [
    `Bearer resource_metadata="${metadataUrl(cfg)}"`,
    `scope="${SCOPE}"`,
    `error="${r.error}"`,
    `error_description="${r.description}"`,
  ].join(", ");
  return Response.json(
    { error: r.error, error_description: r.description },
    { status: r.status, headers: { "WWW-Authenticate": challenge } },
  );
}
