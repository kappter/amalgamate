/**
 * Base-path-compatible deep links for GitHub Pages (`/amalgamate/`) and root (`/`).
 * Uses query parameters (`?u=<universeId>&a=<amalgamationId>` or `?config=<canonicalKey>`)
 * so static hosts never 404 on direct navigation.
 */

export interface ObservatoryDeepLink {
  kind: "shared_amalgamation" | "local_config";
  universeId?: string;
  amalgamationId?: string;
  canonicalKey?: string;
}

export interface PreviousEncounterSnapshot {
  amalgamationId: string;
  versionId: string;
  selectedConceptId: string | null;
  conceptionNoteDraft: string;
  label: string;
  savedAt: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function buildSharedAmalgamationDeepLink(
  baseHref: string,
  universeId: string,
  amalgamationId: string
): string {
  const url = new URL(baseHref);
  url.searchParams.delete("invite");
  url.searchParams.delete("config");
  url.searchParams.set("u", universeId);
  url.searchParams.set("a", amalgamationId);
  return url.toString();
}

export function buildLocalConfigDeepLink(
  baseHref: string,
  canonicalKey: string
): string {
  const url = new URL(baseHref);
  url.searchParams.delete("invite");
  url.searchParams.delete("u");
  url.searchParams.delete("a");
  url.searchParams.set("config", canonicalKey);
  return url.toString();
}

export function parseObservatoryDeepLink(
  search: string
): ObservatoryDeepLink | null {
  const params = new URLSearchParams(search);
  const u = params.get("u")?.trim();
  const a = params.get("a")?.trim();
  if (u && a && UUID_PATTERN.test(u) && UUID_PATTERN.test(a)) {
    return {
      kind: "shared_amalgamation",
      universeId: u,
      amalgamationId: a,
    };
  }

  const config = params.get("config")?.trim();
  if (config && config.includes("::") && config.length <= 240) {
    return {
      kind: "local_config",
      canonicalKey: config,
    };
  }

  return null;
}

export function pushReturnSnapshot(
  stack: readonly PreviousEncounterSnapshot[],
  snapshot: PreviousEncounterSnapshot,
  maxDepth = 10
): PreviousEncounterSnapshot[] {
  const top = stack[stack.length - 1];
  if (top && top.versionId === snapshot.versionId) {
    return [...stack.slice(0, -1), snapshot];
  }
  const next = [...stack, snapshot];
  return next.length > maxDepth ? next.slice(next.length - maxDepth) : next;
}
