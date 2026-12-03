import React, { useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  fetchSafeWebsitePreviewMetadata,
  validateEvidenceDraft,
  validateExternalHttpsUrl,
} from "@/modules/evidence";
import type { EvidenceDraftInput, EvidencePreviewMetadata } from "@/modules/types";
import { cn } from "@/lib/utils";

interface EvidenceSubmissionFormProps {
  /** Submit button label (e.g., "Queue evidence source" or "Submit evidence") */
  submitLabel: string;
  onAddDraft: (draft: EvidenceDraftInput) => Promise<void> | void;
  onCancel?: () => void;
  compact?: boolean;
}

export function EvidenceSubmissionForm({
  submitLabel,
  onAddDraft,
  onCancel,
  compact = false,
}: EvidenceSubmissionFormProps) {
  const [artifactName, setArtifactName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [explanation, setExplanation] = useState("");
  const [previewMetadata, setPreviewMetadata] = useState<
    EvidencePreviewMetadata | undefined
  >(undefined);
  const [fetchingPreview, setFetchingPreview] = useState(false);
  const [previewStatus, setPreviewStatus] = useState<string | null>(null);
  const [thumbBroken, setThumbBroken] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const sourceUrlCheck = sourceUrl.trim()
    ? validateExternalHttpsUrl(sourceUrl, "Supporting source URL")
    : null;
  const thumbUrlCheck = thumbnailUrl.trim()
    ? validateExternalHttpsUrl(thumbnailUrl, "Thumbnail URL")
    : null;

  const handleFetchPreview = async () => {
    setPreviewStatus(null);
    const check = validateExternalHttpsUrl(sourceUrl, "Supporting source URL");
    if (!check.ok) {
      setErrors([check.error]);
      return;
    }
    setErrors([]);
    setFetchingPreview(true);
    try {
      const result = await fetchSafeWebsitePreviewMetadata(check.normalizedUrl);
      setPreviewMetadata(result.metadata);
      if (result.suggestedThumbnailUrl && !thumbnailUrl.trim()) {
        setThumbnailUrl(result.suggestedThumbnailUrl);
        setThumbBroken(false);
      }
      if (result.metadata.pageTitle && !artifactName.trim()) {
        setArtifactName(result.metadata.pageTitle);
      }
      setPreviewStatus(
        result.enrichedFromProvider
          ? `Loaded safe public preview from ${result.metadata.siteName ?? check.hostname}.`
          : `Verified HTTPS link (${check.hostname}). Using graceful link preview fallback.`
      );
    } catch (err) {
      setErrors([
        err instanceof Error
          ? err.message
          : "Could not inspect preview metadata.",
      ]);
    } finally {
      setFetchingPreview(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const draft: EvidenceDraftInput = {
      artifactName,
      sourceUrl,
      thumbnailUrl: thumbnailUrl.trim() || undefined,
      explanation,
      previewMetadata,
    };

    const checked = validateEvidenceDraft(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }

    setErrors([]);
    setSubmitting(true);
    try {
      await onAddDraft({
        artifactName: checked.value.artifactName,
        sourceUrl: checked.value.sourceUrl,
        thumbnailUrl: checked.value.thumbnailUrl,
        explanation: checked.value.explanation,
        previewMetadata: checked.value.previewMetadata,
      });
      setArtifactName("");
      setSourceUrl("");
      setThumbnailUrl("");
      setExplanation("");
      setPreviewMetadata(undefined);
      setPreviewStatus(null);
      setThumbBroken(false);
    } catch (err) {
      setErrors([
        err instanceof Error ? err.message : "Could not record evidence.",
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={cn(
        "space-y-3 rounded-xl border border-sky-400/25 bg-slate-950/75",
        compact ? "p-3" : "p-3.5"
      )}
    >
      {/* Artifact or abstract concept name */}
      <div>
        <label className="block text-[11px] font-medium text-slate-300">
          Existing artifact or abstract concept name{" "}
          <span className="text-sky-300">*</span>
        </label>
        <input
          type="text"
          value={artifactName}
          onChange={(e) => setArtifactName(e.target.value)}
          maxLength={160}
          placeholder="e.g., Hydrofoil Sailboat, Biomimetic Velcro, Fourier Optics..."
          className="mt-1 w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
        />
      </div>

      {/* Supporting HTTPS source URL */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <label className="block text-[11px] font-medium text-slate-300">
            Supporting HTTPS source URL <span className="text-sky-300">*</span>
          </label>
          <button
            type="button"
            onClick={handleFetchPreview}
            disabled={!sourceUrl.trim() || fetchingPreview}
            className="inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] font-medium text-sky-200 transition-colors hover:bg-sky-400/20 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {fetchingPreview ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Sparkles className="h-3 w-3" />
            )}
            <span>Fetch safe preview</span>
          </button>
        </div>
        <div className="relative mt-1">
          <Link2 className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="url"
            value={sourceUrl}
            onChange={(e) => {
              setSourceUrl(e.target.value);
              setPreviewStatus(null);
            }}
            maxLength={2048}
            placeholder="https://en.wikipedia.org/wiki/..."
            className={cn(
              "w-full rounded-lg border bg-slate-900/90 py-1.5 pr-2.5 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none",
              sourceUrlCheck && !sourceUrlCheck.ok
                ? "border-rose-400/60 focus:border-rose-400"
                : "border-slate-400/20 focus:border-sky-400/60"
            )}
          />
        </div>
        {sourceUrlCheck && !sourceUrlCheck.ok && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-300">
            <ShieldAlert className="h-3 w-3 shrink-0" />
            <span>{sourceUrlCheck.error}</span>
          </p>
        )}
        {previewStatus && (
          <p className="mt-1 text-[11px] text-sky-300">{previewStatus}</p>
        )}
      </div>

      {/* Optional direct thumbnail/image HTTPS URL */}
      <div>
        <label className="block text-[11px] font-medium text-slate-300">
          Direct thumbnail / image HTTPS URL{" "}
          <span className="font-normal text-slate-500">
            (optional · externally hosted only, never stored)
          </span>
        </label>
        <div className="relative mt-1">
          <ImageIcon className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="url"
            value={thumbnailUrl}
            onChange={(e) => {
              setThumbnailUrl(e.target.value);
              setThumbBroken(false);
            }}
            maxLength={2048}
            placeholder="https://upload.wikimedia.org/..."
            className={cn(
              "w-full rounded-lg border bg-slate-900/90 py-1.5 pr-2.5 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none",
              thumbUrlCheck && !thumbUrlCheck.ok
                ? "border-rose-400/60 focus:border-rose-400"
                : "border-slate-400/20 focus:border-sky-400/60"
            )}
          />
        </div>
        {thumbUrlCheck && !thumbUrlCheck.ok && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-rose-300">
            <ShieldAlert className="h-3 w-3 shrink-0" />
            <span>{thumbUrlCheck.error}</span>
          </p>
        )}

        {/* Live external thumbnail preview with graceful fallback */}
        {thumbUrlCheck?.ok && (
          <div className="mt-2 flex items-center gap-2.5 rounded-lg border border-slate-400/15 bg-slate-900/70 p-2">
            {!thumbBroken ? (
              <img
                src={thumbUrlCheck.normalizedUrl}
                alt="External thumbnail preview"
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() => setThumbBroken(true)}
                className="h-12 w-16 shrink-0 rounded object-cover"
              />
            ) : (
              <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded border border-slate-400/20 bg-slate-950 text-slate-500">
                <ExternalLink className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-0 flex-1 text-[11px] text-slate-400">
              {thumbBroken ? (
                <span>
                  Thumbnail unavailable or blocked by remote host — a graceful
                  source link card will be shown instead.
                </span>
              ) : (
                <span>
                  External thumbnail rendered directly from{" "}
                  <strong className="text-slate-200">
                    {thumbUrlCheck.hostname}
                  </strong>
                  .
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Brief explanation */}
      <div>
        <label className="block text-[11px] font-medium text-slate-300">
          Brief explanation connecting this evidence to the amalgamation{" "}
          <span className="text-sky-300">*</span>
        </label>
        <textarea
          rows={2}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          maxLength={2000}
          placeholder="Explain how this existing artifact or abstract concept embodies the relationship between these concepts..."
          className="mt-1 w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
        />
      </div>

      {/* Validation error banner */}
      {errors.length > 0 && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200"
        >
          {errors.map((err, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <p className="text-[10px] leading-snug text-slate-500">
          Recorded as <strong className="text-slate-300">user-submitted</strong>{" "}
          (unverified). A URL does not automatically establish validity.
        </p>
        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-400/20 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-400/15 px-3 py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-400/25 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>{submitLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
