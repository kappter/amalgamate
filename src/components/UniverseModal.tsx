import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  DatabaseBackup,
  Globe2,
  KeyRound,
  Lock,
  Plus,
  Share2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import type { UniverseInvitationResult } from "@/modules/supabase/types";
import { cn } from "@/lib/utils";

interface UniverseModalProps {
  open: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  onOpenMigration: () => void;
}

export function UniverseModal({
  open,
  onClose,
  onOpenAuth,
  onOpenMigration,
}: UniverseModalProps) {
  const {
    supabaseConfigured,
    user,
    hasActiveSession,
    pendingEmailConfirmation,
    universes,
    activeSpace,
    activeUniverse,
    pendingInviteToken,
    selectSpace,
    createUniverse,
    createInvitation,
    joinByToken,
  } = useAuthUniverse();

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [inviteInput, setInviteInput] = useState(pendingInviteToken ?? "");
  const [generatedInvite, setGeneratedInvite] =
    useState<UniverseInvitationResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (pendingInviteToken) {
      setInviteInput(pendingInviteToken);
    }
  }, [pendingInviteToken]);

  if (!open) return null;

  const canInviteActive =
    Boolean(activeUniverse) &&
    (activeUniverse?.role === "owner" ||
      activeUniverse?.role === "administrator");

  const handleCreateUniverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const created = await createUniverse({
        name: newName,
        description: newDesc,
      });
      setNewName("");
      setNewDesc("");
      toast.success(`Created private universe "${created.name}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not create universe."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await joinByToken(inviteInput);
      setInviteInput("");
      toast.success(
        res.alreadyMember
          ? `Switched to "${res.universeName}".`
          : `Joined "${res.universeName}" as ${res.role}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not accept invitation."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateInvite = async () => {
    if (!activeUniverse) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const inv = await createInvitation({
        universeId: activeUniverse.id,
        role: "participant",
        maxUses: 10,
        expiresInHours: 168,
      });
      setGeneratedInvite(inv);
      setCopied(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not create invitation."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!generatedInvite) return;
    try {
      await navigator.clipboard.writeText(generatedInvite.shareUrl);
      setCopied(true);
      toast.success("Invitation link copied to clipboard.");
    } catch {
      toast.error("Could not copy automatically — select the link manually.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="universe-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="celestial-panel relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-400/20 bg-[#0b1220] p-5 shadow-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close universes dialog"
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400/30 bg-sky-400/10">
            <Globe2 className="h-4.5 w-4.5 text-sky-300" />
          </div>
          <div>
            <h2
              id="universe-modal-title"
              className="font-display text-lg font-semibold text-slate-50"
            >
              Independent Universes
            </h2>
            <p className="text-xs text-slate-400">
              Each universe maintains its own isolated evaluations, lineage, and
              pioneer history.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/12 p-3 text-xs text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Active Space Selector */}
        <div className="mt-5 space-y-2">
          <h3 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Select Active Observatory
          </h3>

          {/* Personal Local Browser Universe (Always available) */}
          <button
            type="button"
            onClick={() => {
              selectSpace("local");
              toast.success("Switched to Personal Local Universe.");
            }}
            className={cn(
              "flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors",
              activeSpace === "local"
                ? "border-amber-300/55 bg-amber-300/10"
                : "border-slate-400/15 bg-slate-950/60 hover:border-slate-300/30"
            )}
          >
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Lock className="h-3.5 w-3.5 text-amber-300" />
                <span>Personal Local Universe</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Stored only in this browser&apos;s localStorage. Works offline
                without an account.
              </p>
            </div>
            {activeSpace === "local" && (
              <span className="rounded-full bg-amber-300/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                Active
              </span>
            )}
          </button>

          {/* Shared Universes */}
          {universes.map((u) => {
            const active = activeSpace === u.id;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  selectSpace(u.id);
                  setGeneratedInvite(null);
                  toast.success(`Entered shared universe "${u.name}".`);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors",
                  active
                    ? "border-sky-400/55 bg-sky-400/12"
                    : "border-slate-400/15 bg-slate-950/60 hover:border-slate-300/30"
                )}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-100">
                    <Globe2 className="h-3.5 w-3.5 text-sky-300" />
                    <span className="truncate">{u.name}</span>
                    <span className="font-mono-meta rounded-full border border-slate-400/20 bg-slate-900 px-2 py-0.2 text-[10px] text-slate-300 uppercase">
                      {u.role}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-400">
                    {u.description || "Private multi-user intellectual universe"} ·
                    Seed Bank v{u.seedBankVersion}
                  </p>
                </div>
                {active && (
                  <span className="shrink-0 rounded-full bg-sky-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200">
                    Active
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Auth Gate for Creating / Joining Shared Universes */}
        {!supabaseConfigured ? (
          <div className="mt-5 rounded-xl border border-amber-300/25 bg-amber-300/8 p-4 text-xs leading-relaxed text-slate-300">
            Configure{" "}
            <code className="rounded bg-slate-900 px-1 py-0.5 text-amber-200">
              VITE_SUPABASE_URL
            </code>{" "}
            and{" "}
            <code className="rounded bg-slate-900 px-1 py-0.5 text-amber-200">
              VITE_SUPABASE_ANON_KEY
            </code>{" "}
            (see <code className="text-slate-100">docs/SUPABASE_SETUP.md</code>)
            to create private shared universes and invite collaborators.
          </div>
        ) : !hasActiveSession || !user ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/25 bg-sky-400/8 p-4 text-xs text-slate-200">
            <div>
              <div className="font-semibold text-sky-200">
                {pendingEmailConfirmation
                  ? "Confirm your email and sign in to unlock shared universes"
                  : "Sign in or start a Guest session to participate in shared universes"}
              </div>
              <p className="mt-0.5 text-slate-400">
                {pendingEmailConfirmation
                  ? `Email verification is still pending for ${pendingEmailConfirmation}. Shared universes require an active authenticated session.`
                  : pendingInviteToken
                    ? "An invitation link is ready — sign in or continue as Guest to accept it."
                    : "Local exploration always stays open without an account."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="rounded-xl bg-[#e5b567] px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-[#eec57d]"
            >
              Open Identity & Sign In
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-5 border-t border-slate-400/15 pt-5">
            {/* Active Universe Actions: Invite & Local Migration */}
            {activeUniverse && (
              <div className="rounded-xl border border-sky-400/25 bg-slate-950/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold tracking-wider text-sky-200 uppercase">
                      Active Shared Universe: {activeUniverse.name}
                    </h4>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Invite participants or optionally import historical local
                      records.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenMigration();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/35 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-300/20"
                    >
                      <DatabaseBackup className="h-3.5 w-3.5" />
                      <span>Migrate Local History</span>
                    </button>
                    {canInviteActive && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleGenerateInvite}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-400/15 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-400/25 disabled:opacity-60"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Create Invite Link</span>
                      </button>
                    )}
                  </div>
                </div>

                {generatedInvite && (
                  <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-200">
                        Single-display invitation link (hashed in DB)
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-300/40 bg-emerald-400/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-400/25"
                      >
                        {copied ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copied ? "Copied" : "Copy Link"}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      readOnly
                      value={generatedInvite.shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="font-mono-meta mt-2 w-full rounded-lg border border-slate-400/20 bg-slate-950/90 px-2.5 py-1.5 text-[11px] text-slate-200"
                    />
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      Up to {generatedInvite.maxUses} uses · Expires{" "}
                      {new Date(generatedInvite.expiresAt).toLocaleDateString()}.
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Join by Invitation */}
              <form
                onSubmit={handleJoin}
                className="space-y-2.5 rounded-xl border border-slate-400/15 bg-slate-950/60 p-4"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <KeyRound className="h-3.5 w-3.5 text-sky-300" />
                  <span>Join via Invitation</span>
                </div>
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  placeholder="Paste invite link or code"
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !inviteInput.trim()}
                  className="w-full rounded-lg border border-sky-400/40 bg-sky-400/15 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-400/25 disabled:opacity-50"
                >
                  Join Universe
                </button>
              </form>

              {/* Create Private Universe */}
              <form
                onSubmit={handleCreateUniverse}
                className="space-y-2.5 rounded-xl border border-slate-400/15 bg-slate-950/60 p-4"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Plus className="h-3.5 w-3.5 text-amber-300" />
                  <span>Create Private Universe</span>
                </div>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Universe name (e.g. Studio Seminar)"
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
                <input
                  type="text"
                  maxLength={240}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional description"
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-900/90 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || newName.trim().length < 2}
                  className="w-full rounded-lg bg-[#e5b567] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-[#eec57d] disabled:opacity-50"
                >
                  Create Private Universe
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
