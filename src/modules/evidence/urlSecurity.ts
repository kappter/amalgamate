import type {
  EvidenceDraftInput,
  EvidencePreviewMetadata,
} from "../types";

export const EVIDENCE_LIMITS = {
  artifactNameMin: 2,
  artifactNameMax: 160,
  explanationMin: 5,
  explanationMax: 2000,
  urlMax: 2048,
  attributionMax: 160,
  reportDetailsMax: 1000,
} as const;

export interface UrlValidationSuccess {
  ok: true;
  normalizedUrl: string;
  hostname: string;
  sourceKind: string;
}

export interface UrlValidationFailure {
  ok: false;
  error: string;
}

export type UrlValidationResult = UrlValidationSuccess | UrlValidationFailure;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "ip6-localhost",
  "ip6-loopback",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".localdomain",
  ".home.arpa",
  ".lan",
  ".corp",
  ".intranet",
];

// Matches standard public DNS domain names with an alphabetic TLD (no raw IPs)
const PUBLIC_DNS_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$/;

// Reject control characters, whitespace inside URLs, backslashes, and HTML/script delimiters
const UNSAFE_URL_CHARS_RE = /[\u0000-\u0020\u007F<>"'`\\]/;

/**
 * Strips ASCII control characters and bidi overrides while keeping plain UTF-8 text.
 * React auto-escapes all rendered strings; this provides defense-in-depth before storage.
 */
export function sanitizePlainText(input: string, maxLength: number): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim()
    .slice(0, maxLength);
}

/**
 * Detects IPv4, IPv6, decimal, hex, or octal IP obfuscations to prevent SSRF.
 */
function isIpOrObfuscatedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower.startsWith("[") || lower.includes(":")) return true;
  // Purely numeric (e.g., 2130706433) or hex (0x7f000001) or dotted numeric
  if (/^(?:0x[0-9a-f]+|[0-9]+)$/i.test(lower)) return true;
  if (/^(?:(?:0x[0-9a-f]+|[0-9]+)\.){1,3}(?:0x[0-9a-f]+|[0-9]+)$/i.test(lower)) {
    return true;
  }
  return false;
}

export function classifySourceKind(hostname: string): string {
  const host = hostname.toLowerCase();
  if (host.endsWith("wikipedia.org")) return "Wikipedia";
  if (host === "arxiv.org" || host.endsWith(".arxiv.org")) return "arXiv";
  if (host === "doi.org" || host.endsWith(".doi.org")) return "DOI Reference";
  if (host === "plato.stanford.edu") return "Stanford Encyclopedia";
  if (host === "pubmed.ncbi.nlm.nih.gov" || host.endsWith(".ncbi.nlm.nih.gov"))
    return "PubMed / NIH";
  if (host === "github.com" || host.endsWith(".github.com")) return "GitHub";
  if (host.endsWith(".edu") || host.endsWith(".ac.uk")) return "Academic Source";
  if (host.endsWith(".gov")) return "Public / Government";
  if (host.endsWith("wikimedia.org") || host.endsWith("unsplash.com"))
    return "Public Media";
  return "Web Source";
}

/**
 * Validates an external HTTPS URL for supporting evidence or direct thumbnail display.
 *
 * Security protections:
 * - Strictly requires `https:` (blocks `http:`, `javascript:`, `data:`, `vbscript:`,
 *   `file:`, `blob:`, `ftp:`, and protocol-relative URLs).
 * - Blocks embedded credentials (`https://user:pass@host`) and non-standard ports.
 * - Blocks XSS delimiters and control characters.
 * - Blocks localhost, internal suffixes, raw IPv4/IPv6 addresses, cloud metadata
 *   endpoints (169.254.169.254), and decimal/hex/octal IP obfuscations to prevent SSRF.
 */
export function validateExternalHttpsUrl(
  rawUrl: string,
  label: "Supporting source URL" | "Thumbnail URL" = "Supporting source URL"
): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: `${label} is required.` };
  }

  if (trimmed.length > EVIDENCE_LIMITS.urlMax) {
    return {
      ok: false,
      error: `${label} exceeds the ${EVIDENCE_LIMITS.urlMax}-character limit.`,
    };
  }

  if (UNSAFE_URL_CHARS_RE.test(trimmed)) {
    return {
      ok: false,
      error: `${label} contains unsafe characters or spaces.`,
    };
  }

  if (!/^https:\/\//i.test(trimmed)) {
    return {
      ok: false,
      error: `${label} must begin with https:// (unsafe or insecure protocols are rejected).`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: `${label} is not a valid URL.`,
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      error: `${label} must use the HTTPS protocol.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: `${label} must not include embedded credentials.`,
    };
  }

  if (parsed.port && parsed.port !== "443") {
    return {
      ok: false,
      error: `${label} must use the standard HTTPS port.`,
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname.length > 253) {
    return { ok: false, error: `${label} has an invalid hostname.` };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    return {
      ok: false,
      error: `${label} cannot point to localhost or private/internal network hosts.`,
    };
  }

  if (isIpOrObfuscatedHost(hostname)) {
    return {
      ok: false,
      error: `${label} must use a public domain name rather than an IP address.`,
    };
  }

  if (!PUBLIC_DNS_HOST_RE.test(hostname)) {
    return {
      ok: false,
      error: `${label} must reference a valid public domain name.`,
    };
  }

  // Reconstruct normalized URL (strips redundant :443)
  parsed.port = "";
  const normalizedUrl = parsed.toString();

  return {
    ok: true,
    normalizedUrl,
    hostname,
    sourceKind: classifySourceKind(hostname),
  };
}

/**
 * Derives zero-network, SSRF-proof structured website preview metadata directly
 * from a validated external HTTPS URL.
 */
export function deriveSafePreviewMetadata(
  normalizedUrl: string
): EvidencePreviewMetadata {
  const parsed = new URL(normalizedUrl);
  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const segments = parsed.pathname
    .split("/")
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    })
    .filter(Boolean)
    .slice(0, 3);

  const pathSummary =
    segments.length > 0
      ? sanitizePlainText(segments.join(" / ").replace(/_/g, " "), 160)
      : undefined;

  return {
    siteName: hostname,
    sourceKind: classifySourceKind(parsed.hostname),
    pathSummary,
  };
}

export interface ValidatedEvidenceDraft {
  artifactName: string;
  sourceUrl: string;
  sourceDomain: string;
  thumbnailUrl?: string;
  explanation: string;
  attributionLabel?: string;
  previewMetadata: EvidencePreviewMetadata;
}

export function validateEvidenceDraft(
  draft: EvidenceDraftInput
):
  | { ok: true; value: ValidatedEvidenceDraft }
  | { ok: false; errors: string[] } {
  const errors: string[] = [];

  const artifactName = sanitizePlainText(
    draft.artifactName ?? "",
    EVIDENCE_LIMITS.artifactNameMax
  );
  if (artifactName.length < EVIDENCE_LIMITS.artifactNameMin) {
    errors.push(
      `Artifact or concept name must be at least ${EVIDENCE_LIMITS.artifactNameMin} characters.`
    );
  }

  const urlCheck = validateExternalHttpsUrl(
    draft.sourceUrl ?? "",
    "Supporting source URL"
  );
  if (!urlCheck.ok) {
    errors.push(urlCheck.error);
  }

  let cleanThumbnailUrl: string | undefined;
  if (draft.thumbnailUrl && draft.thumbnailUrl.trim().length > 0) {
    const thumbCheck = validateExternalHttpsUrl(
      draft.thumbnailUrl,
      "Thumbnail URL"
    );
    if (!thumbCheck.ok) {
      errors.push(thumbCheck.error);
    } else {
      cleanThumbnailUrl = thumbCheck.normalizedUrl;
    }
  }

  const explanation = sanitizePlainText(
    draft.explanation ?? "",
    EVIDENCE_LIMITS.explanationMax
  );
  if (explanation.length < EVIDENCE_LIMITS.explanationMin) {
    errors.push(
      `Please provide a brief explanation (at least ${EVIDENCE_LIMITS.explanationMin} characters) connecting the evidence to this amalgamation.`
    );
  }

  const attributionLabel = draft.attributionLabel
    ? sanitizePlainText(draft.attributionLabel, EVIDENCE_LIMITS.attributionMax) ||
      undefined
    : undefined;

  if (errors.length > 0 || !urlCheck.ok) {
    return { ok: false, errors };
  }

  const baseMeta = deriveSafePreviewMetadata(urlCheck.normalizedUrl);
  const mergedMeta: EvidencePreviewMetadata = {
    siteName: draft.previewMetadata?.siteName
      ? sanitizePlainText(draft.previewMetadata.siteName, 100)
      : baseMeta.siteName,
    pageTitle: draft.previewMetadata?.pageTitle
      ? sanitizePlainText(draft.previewMetadata.pageTitle, 180)
      : undefined,
    description: draft.previewMetadata?.description
      ? sanitizePlainText(draft.previewMetadata.description, 360)
      : undefined,
    sourceKind: draft.previewMetadata?.sourceKind
      ? sanitizePlainText(draft.previewMetadata.sourceKind, 48)
      : baseMeta.sourceKind,
    pathSummary: draft.previewMetadata?.pathSummary
      ? sanitizePlainText(draft.previewMetadata.pathSummary, 160)
      : baseMeta.pathSummary,
  };

  return {
    ok: true,
    value: {
      artifactName,
      sourceUrl: urlCheck.normalizedUrl,
      sourceDomain: urlCheck.hostname,
      thumbnailUrl: cleanThumbnailUrl,
      explanation,
      attributionLabel,
      previewMetadata: mergedMeta,
    },
  };
}
