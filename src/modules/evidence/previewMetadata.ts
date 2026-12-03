import type { EvidencePreviewMetadata } from "../types";
import {
  deriveSafePreviewMetadata,
  sanitizePlainText,
  validateExternalHttpsUrl,
} from "./urlSecurity";

export interface SafePreviewResult {
  metadata: EvidencePreviewMetadata;
  /** Optional externally hosted HTTPS thumbnail URL suggested by allowlisted JSON metadata (never downloaded or stored as a file) */
  suggestedThumbnailUrl?: string;
  enrichedFromProvider: boolean;
}

/**
 * Safely obtains lightweight website preview metadata where permitted without
 * running an open server-side proxy (eliminating SSRF) and without ever
 * downloading, uploading, caching, or storing image files.
 *
 * - Always begins with zero-network structural metadata derived from the validated URL.
 * - For strictly allowlisted CORS-enabled public knowledge APIs (currently Wikipedia
 *   REST v1 JSON summaries), optionally fetches plain JSON metadata client-side
 *   with `credentials: "omit"` and a 3.5 s timeout.
 * - For all other domains or on any network/CORS failure, gracefully falls back
 *   to the structural domain link preview.
 */
export async function fetchSafeWebsitePreviewMetadata(
  rawUrl: string,
  fetchImpl: typeof fetch | undefined = typeof fetch !== "undefined"
    ? fetch
    : undefined
): Promise<SafePreviewResult> {
  const checked = validateExternalHttpsUrl(rawUrl, "Supporting source URL");
  if (!checked.ok) {
    throw new Error(checked.error);
  }

  const fallbackMeta = deriveSafePreviewMetadata(checked.normalizedUrl);
  if (!fetchImpl) {
    return { metadata: fallbackMeta, enrichedFromProvider: false };
  }

  const parsed = new URL(checked.normalizedUrl);
  const wikiMatch = parsed.hostname.match(/^([a-z]{2,3})\.wikipedia\.org$/i);
  if (wikiMatch && parsed.pathname.startsWith("/wiki/")) {
    const lang = wikiMatch[1].toLowerCase();
    const rawTitle = parsed.pathname.slice("/wiki/".length).split("/")[0];
    if (rawTitle && !rawTitle.includes(":")) {
      const apiUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        decodeURIComponent(rawTitle)
      )}`;
      const controller =
        typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller
        ? setTimeout(() => controller.abort(), 3500)
        : null;
      try {
        const res = await fetchImpl(apiUrl, {
          method: "GET",
          mode: "cors",
          credentials: "omit",
          headers: { Accept: "application/json" },
          signal: controller?.signal,
        });
        if (res.ok) {
          const json = (await res.json()) as {
            title?: unknown;
            extract?: unknown;
            thumbnail?: { source?: unknown };
          };
          const pageTitle =
            typeof json.title === "string"
              ? sanitizePlainText(json.title, 180)
              : undefined;
          const description =
            typeof json.extract === "string"
              ? sanitizePlainText(json.extract, 320)
              : undefined;

          let suggestedThumbnailUrl: string | undefined;
          if (typeof json.thumbnail?.source === "string") {
            const thumbCheck = validateExternalHttpsUrl(
              json.thumbnail.source,
              "Thumbnail URL"
            );
            if (thumbCheck.ok) {
              suggestedThumbnailUrl = thumbCheck.normalizedUrl;
            }
          }

          return {
            metadata: {
              ...fallbackMeta,
              siteName: `Wikipedia (${lang.toUpperCase()})`,
              pageTitle,
              description,
            },
            suggestedThumbnailUrl,
            enrichedFromProvider: true,
          };
        }
      } catch {
        // Graceful fallback when offline, timed out, or blocked by CSP/CORS
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  return { metadata: fallbackMeta, enrichedFromProvider: false };
}
