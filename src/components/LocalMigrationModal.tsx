import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  DatabaseBackup,
  Lock,
  ShieldAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import { summarizeLocalMigration } from "@/modules/migration";
import type { LocalMigrationReceipt } from "@/modules/supabase/types";

interface LocalMigrationModalProps {
  open: boolean;
  onClose: () => void;
}

export function LocalMigrationModal({
  open,
  onClose,
}: LocalMigrationModalProps) {
  const { state } = useAmalgamator();
  const { user, universes, activeUniverse, migrateLocalHistory } =
    useAuthUniverse();

  const [targetUniverseId, setTargetUniverseId] = useState<string>(
    activeUniverse?.id ?? universes[0]?.id ?? ""
  );
  const [includePrivateNotes, setIncludePrivateNotes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<LocalMigrationReceipt | null>(null);

  const preview = useMemo(() => summarizeLocalMigration(state), [state]);

  if (!open) return null;

  const selectedUniverseId =
    targetUniverseId || activeUniverse?.id || universes[0]?.id || "";

  const handleRunMigration = async () => {
    if (!selectedUniverseId) {
      setErrorMsg("Select a destination shared universe first.");
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await migrateLocalHistory(state, selectedUniverseId, {
        includePrivateNotes,
      });
      setReceipt(res);
      toast.success(
        `Local history migration complete (${res.evaluationsImported} evaluations imported, ${res.duplicatesSkipped} duplicates skipped).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Local history migration failed."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="celestial-panel relative w-full max-w-xl rounded-2xl border border-slate-400/20 bg-[#0b1220] p-5 shadow-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close local migration dialog"
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-300/10">
            <DatabaseBackup className="h-4.5 w-4.5 text-amber-300" />
          </div>
          <div>
            <h2
              id="migration-modal-title"
              className="font-display text-lg font-semibold text-slate-50"
            >
              Migrate Local History
            </h2>
            <p className="text-xs text-slate-400">
              Explicit, duplicate-safe import from browser localStorage into a
              selected shared universe.
            </p>
          </div>
        </div>

        {/* Eligible local record summary */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { label: "Encounters", val: preview.amalgamationsCount },
            { label: "Versions", val: preview.versionsCount },
            { label: "Evaluations", val: preview.evaluationsCount },
            { label: "Private Notes", val: preview.privateNotesCount },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-400/14 bg-slate-950/70 p-3 text-center"
            >
              <div className="font-mono-meta text-lg font-semibold text-amber-200">
                {stat.val}
              </div>
              <div className="text-[11px] text-slate-400">{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Epistemic & Privacy Safeguards (Workstream G) */}
        <div className="mt-4 space-y-2 rounded-xl border border-slate-400/16 bg-slate-950/60 p-3.5 text-xs leading-relaxed text-slate-300">
          <div className="flex items-center gap-1.5 font-semibold text-amber-200">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
            <span>Integrity Safeguards</span>
          </div>
          <ul className="list-disc space-y-1 pl-4 text-slate-400">
            <li>
              Original browser timestamps are preserved in{" "}
              <code className="text-slate-200">original_recorded_at</code> and
              kept distinct from server-verified timestamps.
            </li>
            <li>
              Historical local pioneer flags (
              {preview.historicalPioneerEvaluationsCount}) are{" "}
              <strong className="text-slate-200">never</strong> elevated to
              verified universe-first discoveries.
            </li>
            <li>
              Deterministic fingerprints prevent duplicate imports if you repeat
              migration later. Your local browser history remains untouched.
            </li>
          </ul>
        </div>

        {!user || universes.length === 0 ? (
          <div className="mt-4 rounded-xl border border-amber-300/25 bg-amber-300/8 p-3.5 text-xs text-amber-100">
            Sign in and create or join at least one shared universe before
            migrating local records.
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="migration-target-universe"
                className="block text-xs font-medium text-slate-300"
              >
                Destination shared universe
              </label>
              <select
                id="migration-target-universe"
                value={selectedUniverseId}
                onChange={(e) => setTargetUniverseId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 focus:border-amber-300/60 focus:outline-none"
              >
                {universes.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-400/15 bg-slate-950/60 p-3 text-xs">
              <input
                type="checkbox"
                checked={includePrivateNotes}
                onChange={(e) => setIncludePrivateNotes(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-400"
              />
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Lock className="h-3 w-3 text-sky-300" />
                  <span>
                    Include Moment of Conception notes ({preview.privateNotesCount})
                  </span>
                </div>
                <p className="mt-0.5 text-slate-400">
                  Optional. Imported notes are locked strictly to{" "}
                  <strong className="text-slate-200">private</strong> visibility
                  (visible only to your account) and are never auto-published.
                </p>
              </div>
            </label>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/12 p-3 text-xs text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {receipt && (
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-100">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                  <span>Migration Verified</span>
                </div>
                <p className="mt-1 text-slate-200">
                  Imported {receipt.amalgamationsImported} encounters,{" "}
                  {receipt.versionsImported} versions,{" "}
                  {receipt.evaluationsImported} evaluations, and{" "}
                  {receipt.privateNotesImported} private notes. Duplicates safely
                  skipped: <strong>{receipt.duplicatesSkipped}</strong>.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-400/20 px-4 py-2 text-xs font-medium text-slate-300 hover:text-slate-100"
              >
                Close
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  !selectedUniverseId ||
                  preview.amalgamationsCount === 0
                }
                onClick={handleRunMigration}
                className="rounded-xl bg-[#e5b567] px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-[#eec57d] disabled:opacity-50"
              >
                {busy ? "Importing..." : "Import Local History"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
