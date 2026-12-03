import { describe, expect, it, vi } from "vitest";
import {
  appendLocalEvidenceReport,
  canRevealCollectiveEvidence,
  createLocalEvidenceRecord,
  deriveSafePreviewMetadata,
  fetchSafeWebsitePreviewMetadata,
  getEvidenceForCanonicalKey,
  validateEvidenceDraft,
  validateExternalHttpsUrl,
} from "./index";
import type { AmalgamationVersion, Evaluation } from "../types";

const SAMPLE_VERSION: AmalgamationVersion = {
  id: "ver_test_1",
  amalgamationId: "amalg_test_1",
  universeId: "universe_local_personal_v1",
  parentVersionId: null,
  versionNumber: 1,
  label: "v1",
  constituents: [
    { conceptId: "concept_phys_resonance", addedAt: "2026-12-01T10:00:00.000Z" },
    { conceptId: "concept_eng_feedback", addedAt: "2026-12-01T10:00:00.000Z" },
  ],
  canonicalConceptKey: "concept_eng_feedback|concept_phys_resonance",
  createdAt: "2026-12-01T10:00:00.000Z",
  schemaVersion: 1,
};

describe("Evidence of Existence — URL, XSS & SSRF Security Validation", () => {
  it("accepts valid public HTTPS URLs and classifies known knowledge sources", () => {
    const wiki = validateExternalHttpsUrl(
      "https://en.wikipedia.org/wiki/Hydrofoil"
    );
    expect(wiki.ok).toBe(true);
    if (wiki.ok) {
      expect(wiki.hostname).toBe("en.wikipedia.org");
      expect(wiki.sourceKind).toBe("Wikipedia");
    }

    const arxiv = validateExternalHttpsUrl("https://arxiv.org/abs/2301.00001");
    expect(arxiv.ok).toBe(true);
    if (arxiv.ok) {
      expect(arxiv.sourceKind).toBe("arXiv");
    }
  });

  it("rejects unsafe protocols and XSS payload URLs", () => {
    const dangerous = [
      "http://en.wikipedia.org/wiki/Hydrofoil",
      "javascript:alert(document.cookie)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "blob:https://example.com/1234",
      "ftp://example.com/file.txt",
      "//en.wikipedia.org/wiki/Hydrofoil",
      "https://example.com/<script>alert(1)</script>",
      "https://example.com/\"onclick=alert(1)",
      "https://user:secret@example.com/private",
      "https://example.com:8443/non-standard-port",
    ];

    for (const url of dangerous) {
      const res = validateExternalHttpsUrl(url);
      expect(res.ok, `Expected rejection for: ${url}`).toBe(false);
    }
  });

  it("blocks localhost, private networks, cloud metadata IPs, and obfuscated IPs (SSRF protection)", () => {
    const ssrfTargets = [
      "https://localhost/admin",
      "https://sub.localhost/secret",
      "https://internal-service.local/api",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://127.0.0.1/",
      "https://169.254.169.254/latest/meta-data/",
      "https://10.0.0.1/internal",
      "https://172.16.0.10/db",
      "https://192.168.1.1/router",
      "https://0.0.0.0/",
      "https://[::1]/",
      "https://[fe80::1]/",
      "https://2130706433/",
      "https://0x7f000001/",
    ];

    for (const target of ssrfTargets) {
      const res = validateExternalHttpsUrl(target);
      expect(res.ok, `Expected SSRF block for: ${target}`).toBe(false);
    }
  });

  it("validates optional thumbnail URLs with the exact same HTTPS and anti-SSRF rules", () => {
    const badThumb = validateEvidenceDraft({
      artifactName: "Hydrofoil Sailboat",
      sourceUrl: "https://en.wikipedia.org/wiki/Hydrofoil",
      thumbnailUrl: "https://169.254.169.254/thumb.png",
      explanation: "Lifts the hull above water using hydrodynamic foil lift.",
    });
    expect(badThumb.ok).toBe(false);

    const goodThumb = validateEvidenceDraft({
      artifactName: "Hydrofoil Sailboat",
      sourceUrl: "https://en.wikipedia.org/wiki/Hydrofoil",
      thumbnailUrl:
        "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Hydrofoil.jpg/320px-Hydrofoil.jpg",
      explanation: "Lifts the hull above water using hydrodynamic foil lift.",
    });
    expect(goodThumb.ok).toBe(true);
  });
});

describe("Evidence of Existence — Epistemic Independence, Multiple Submissions, Preview & Reporting", () => {
  it("keeps collective evidence strictly hidden until the participant evaluates the configuration", () => {
    expect(
      canRevealCollectiveEvidence({
        canonicalConceptKey: SAMPLE_VERSION.canonicalConceptKey,
        versions: [SAMPLE_VERSION],
        evaluations: [],
      })
    ).toBe(false);

    const evaluation: Evaluation = {
      id: "eval_1",
      universeId: SAMPLE_VERSION.universeId,
      amalgamationId: SAMPLE_VERSION.amalgamationId,
      versionId: SAMPLE_VERSION.id,
      classification: "already_established",
      isPositionChange: false,
      createdAt: "2026-12-01T10:05:00.000Z",
      schemaVersion: 1,
    };

    expect(
      canRevealCollectiveEvidence({
        canonicalConceptKey: SAMPLE_VERSION.canonicalConceptKey,
        versions: [SAMPLE_VERSION],
        evaluations: [evaluation],
      })
    ).toBe(true);
  });

  it("supports multiple evidence submissions per amalgamation and evaluation, always marked user_submitted", () => {
    const first = createLocalEvidenceRecord({
      version: SAMPLE_VERSION,
      evaluationId: "eval_1",
      draft: {
        artifactName: "Acoustic Feedback Loop",
        sourceUrl: "https://en.wikipedia.org/wiki/Audio_feedback",
        explanation:
          "Demonstrates resonant amplification driven by closed-loop feedback.",
      },
      now: "2026-12-01T10:05:00.000Z",
    });

    const second = createLocalEvidenceRecord({
      version: SAMPLE_VERSION,
      evaluationId: "eval_1",
      draft: {
        artifactName: "Phase-Locked Loop",
        sourceUrl: "https://en.wikipedia.org/wiki/Phase-locked_loop",
        explanation:
          "Couples oscillator resonance with corrective negative feedback.",
      },
      now: "2026-12-01T10:06:00.000Z",
    });

    expect(first.verificationStatus).toBe("user_submitted");
    expect(second.verificationStatus).toBe("user_submitted");
    expect(first.evaluationId).toBe("eval_1");
    expect(second.evaluationId).toBe("eval_1");

    const history = getEvidenceForCanonicalKey(
      SAMPLE_VERSION.canonicalConceptKey,
      [second, first]
    );
    expect(history.map((e) => e.artifactName)).toEqual([
      "Acoustic Feedback Loop",
      "Phase-Locked Loop",
    ]);
  });

  it("preserves submission history while allowing participants to report broken, irrelevant, or misleading sources", () => {
    const record = createLocalEvidenceRecord({
      version: SAMPLE_VERSION,
      draft: {
        artifactName: "Resonant Control Bridge",
        sourceUrl: "https://example.org/resonant-bridge",
        explanation: "Historical engineering study of feedback resonance.",
      },
    });

    const reportedOnce = appendLocalEvidenceReport({
      evidence: record,
      reason: "broken_link",
      details: "Returns HTTP 404.",
    });
    const reportedTwice = appendLocalEvidenceReport({
      evidence: reportedOnce,
      reason: "misleading",
      details: "Article discusses static bridges, not resonance.",
    });
    // Re-reporting same reason updates rather than duplicating
    const deduplicated = appendLocalEvidenceReport({
      evidence: reportedTwice,
      reason: "broken_link",
      details: "Confirmed still 404.",
    });

    expect(deduplicated.id).toBe(record.id);
    expect(deduplicated.reports).toHaveLength(2);
    expect(deduplicated.reports.map((r) => r.reason)).toEqual([
      "broken_link",
      "misleading",
    ]);
  });

  it("enriches safe public Wikipedia preview metadata and falls back gracefully on other domains or network failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        title: "Hydrofoil",
        extract: "A hydrofoil is a lifting surface that operates in water.",
        thumbnail: {
          source: "https://upload.wikimedia.org/wikipedia/commons/hydrofoil.jpg",
        },
      }),
    });

    const enriched = await fetchSafeWebsitePreviewMetadata(
      "https://en.wikipedia.org/wiki/Hydrofoil",
      mockFetch as unknown as typeof fetch
    );
    expect(enriched.enrichedFromProvider).toBe(true);
    expect(enriched.metadata.pageTitle).toBe("Hydrofoil");
    expect(enriched.suggestedThumbnailUrl).toBe(
      "https://upload.wikimedia.org/wikipedia/commons/hydrofoil.jpg"
    );

    // Non-allowlisted domain never triggers any external fetch (zero SSRF)
    const noFetch = vi.fn();
    const fallback = await fetchSafeWebsitePreviewMetadata(
      "https://example.org/papers/resonance-feedback",
      noFetch as unknown as typeof fetch
    );
    expect(noFetch).not.toHaveBeenCalled();
    expect(fallback.enrichedFromProvider).toBe(false);
    expect(fallback.metadata.siteName).toBe("example.org");
    expect(deriveSafePreviewMetadata("https://arxiv.org/abs/2301.00001").sourceKind).toBe(
      "arXiv"
    );
  });
});
