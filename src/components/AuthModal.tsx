import React, { useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  KeyRound,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import { cn } from "@/lib/utils";

type AuthView = "signin" | "signup" | "guest" | "recovery" | "upgrade";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onOpenUniverses?: () => void;
}

export function AuthModal({ open, onClose, onOpenUniverses }: AuthModalProps) {
  const {
    supabaseConfigured,
    user,
    hasActiveSession,
    pendingEmailConfirmation,
    participationState,
    signInGuest,
    signUp,
    resendConfirmation,
    signIn,
    upgradeGuest,
    requestPasswordReset,
    signOut,
  } = useAuthUniverse();

  const [view, setView] = useState<AuthView>(
    participationState === "anonymous_authenticated" ? "upgrade" : "signin"
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (!open) return null;

  const resetMessages = () => {
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setSubmitting(true);
    try {
      await signIn(email, password);
      toast.success("Signed in to your Amalgamator account.");
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setSubmitting(true);
    try {
      const res = await signUp(email, password, displayName);
      if (res.emailConfirmationRequired) {
        setInfoMsg(
          res.alreadyRegisteredHint
            ? "If this email is not yet registered, a confirmation link has been sent. If you already created an account, please sign in or use password recovery."
            : "Confirmation email sent. Your account is pending verification — open the link in your inbox, then sign in here to activate shared universes."
        );
      } else {
        toast.success("Registered account created and signed in.");
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setSubmitting(true);
    try {
      await signInGuest(displayName);
      toast.success(
        "Anonymous authenticated session started. You can upgrade to a registered account at any time without losing work."
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Anonymous sign-in failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setSubmitting(true);
    try {
      const res = await upgradeGuest(email, password, displayName);
      if (res.emailVerificationPending) {
        setInfoMsg(
          "Verification link sent to your email. Once confirmed, your guest identity and all universe contributions become permanently registered."
        );
      } else {
        toast.success(
          "Guest identity upgraded to a permanent registered account with all contributions preserved."
        );
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Account upgrade failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setInfoMsg(
        "If an account exists for that email address, a password recovery link has been sent."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not send recovery email."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    const targetEmail = pendingEmailConfirmation || email.trim();
    if (!targetEmail) return;
    resetMessages();
    setSubmitting(true);
    try {
      await resendConfirmation(targetEmail);
      setInfoMsg(
        `A fresh confirmation link has been sent to ${targetEmail}. Check your inbox and spam folder, then sign in.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not resend confirmation email."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    resetMessages();
    setSubmitting(true);
    try {
      await signOut();
      toast.success("Signed out. Your local browser observatory remains intact.");
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sign-out failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="celestial-panel relative w-full max-w-lg rounded-2xl border border-slate-400/20 bg-[#0b1220] p-5 shadow-2xl sm:p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close identity dialog"
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-300/30 bg-amber-300/10">
            <ShieldCheck className="h-4.5 w-4.5 text-amber-300" />
          </div>
          <div>
            <h2
              id="auth-modal-title"
              className="font-display text-lg font-semibold text-slate-50"
            >
              Identity & Participation
            </h2>
            <p className="text-xs text-slate-400">
              Explore locally without an account, or authenticate to join shared
              universes.
            </p>
          </div>
        </div>

        {/* Participation State Summary Banner */}
        <div className="mt-4 rounded-xl border border-slate-400/15 bg-slate-950/70 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-slate-300">Current state</span>
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                hasActiveSession && participationState === "registered"
                  ? "border-emerald-400/40 bg-emerald-400/12 text-emerald-200"
                  : hasActiveSession && participationState === "anonymous_authenticated"
                    ? "border-sky-400/40 bg-sky-400/12 text-sky-200"
                    : pendingEmailConfirmation
                      ? "border-amber-400/50 bg-amber-400/15 text-amber-100"
                      : "border-amber-300/30 bg-amber-300/10 text-amber-200"
              )}
            >
              {hasActiveSession && participationState === "registered"
                ? "Registered Participant"
                : hasActiveSession && participationState === "anonymous_authenticated"
                  ? "Anonymous Authenticated Guest"
                  : pendingEmailConfirmation
                    ? "Email Confirmation Pending (Not Signed In)"
                    : "Local Exploration (No Account)"}
            </span>
          </div>
          {hasActiveSession && user ? (
            <p className="mt-1.5 text-slate-400">
              Signed in as{" "}
              <span className="font-medium text-slate-200">
                {user.displayName}
              </span>
              {user.email ? ` (${user.email})` : " (temporary guest session)"}.
              {user.pendingEmailChange
                ? ` Verification pending for ${user.pendingEmailChange}.`
                : ""}
            </p>
          ) : pendingEmailConfirmation ? (
            <div className="mt-2 space-y-2 text-slate-300">
              <p>
                Confirmation pending for{" "}
                <span className="font-medium text-amber-200">
                  {pendingEmailConfirmation}
                </span>
                . You are currently exploring locally without an active shared
                session. Confirm the link in your inbox, then sign in to create
                or join shared universes.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleResendConfirmation}
                  className="rounded-lg border border-amber-300/40 bg-amber-300/12 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-300/20 disabled:opacity-60"
                >
                  Resend confirmation email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView("signin");
                    setEmail(pendingEmailConfirmation);
                    resetMessages();
                  }}
                  className="rounded-lg border border-slate-400/25 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-slate-300/40"
                >
                  Go to Sign In
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Honest Unconfigured Notice when Supabase env vars are absent */}
        {!supabaseConfigured ? (
          <div className="mt-4 space-y-3 rounded-xl border border-amber-300/25 bg-amber-300/8 p-4 text-xs leading-relaxed text-slate-300">
            <div className="flex items-center gap-2 font-semibold text-amber-200">
              <Sparkles className="h-4 w-4 text-amber-300" />
              <span>Running in Local-Only Observatory Mode</span>
            </div>
            <p>
              This deployment does not currently have{" "}
              <code className="rounded bg-slate-900 px-1 py-0.5 text-[11px] text-amber-200">
                VITE_SUPABASE_URL
              </code>{" "}
              and{" "}
              <code className="rounded bg-slate-900 px-1 py-0.5 text-[11px] text-amber-200">
                VITE_SUPABASE_ANON_KEY
              </code>{" "}
              configured. All local encounters, Living Canvas exploration,
              conception notes, evaluations, and lineage history work completely
              offline in your browser.
            </p>
            <p className="text-slate-400">
              To activate shared universes, invitations, and genuine multi-user
              Buzz, follow{" "}
              <code className="rounded bg-slate-900 px-1 py-0.5 text-[11px] text-slate-200">
                docs/SUPABASE_SETUP.md
              </code>{" "}
              and configure your public Supabase variables in{" "}
              <code className="rounded bg-slate-900 px-1 py-0.5 text-[11px] text-slate-200">
                .env.local
              </code>{" "}
              or GitHub Pages Actions Secrets.
            </p>
          </div>
        ) : hasActiveSession && user ? (
          <div className="mt-4 space-y-4">
            {/* Anonymous-to-Registered Upgrade Path */}
            {user.isAnonymous && (
              <form
                onSubmit={handleUpgrade}
                className="space-y-3 rounded-xl border border-sky-400/30 bg-sky-400/8 p-4"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
                  <ArrowUpRight className="h-4 w-4" />
                  <span>
                    Upgrade to Registered Account (keeps all contributions)
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Attach an email and password to your current guest identity so
                  your universe memberships, evaluations, private notes, and
                  pioneer proposals persist across devices.
                </p>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Display name (optional)"
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password (min 8 characters)"
                  className="w-full rounded-lg border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-sky-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-60"
                >
                  {submitting ? "Upgrading..." : "Upgrade Guest Account"}
                </button>
              </form>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/12 p-3 text-xs text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {infoMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/12 p-3 text-xs text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {onOpenUniverses && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUniverses();
                  }}
                  className="rounded-xl border border-amber-300/35 bg-amber-300/12 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-300/20"
                >
                  Manage Shared Universes
                </button>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-red-400/40 hover:text-red-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Auth Mode Switcher */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-400/15 bg-slate-950/80 p-1 text-xs">
              {(
                [
                  { id: "signin", label: "Sign In", icon: UserCheck },
                  { id: "signup", label: "Register", icon: UserPlus },
                  { id: "guest", label: "Guest", icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = view === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setView(tab.id);
                      resetMessages();
                    }}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition-colors",
                      active
                        ? "bg-amber-300/15 text-amber-100"
                        : "text-slate-400 hover:text-slate-200"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/12 p-3 text-xs text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {infoMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/12 p-3 text-xs text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            {view === "signin" && (
              <form onSubmit={handleSignIn} className="space-y-3">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setView("recovery");
                      resetMessages();
                    }}
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-200"
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>Forgot password?</span>
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#e5b567] px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-[#eec57d] disabled:opacity-60"
                >
                  {submitting ? "Signing in..." : "Sign In"}
                </button>
              </form>
            )}

            {view === "signup" && (
              <form onSubmit={handleSignUp} className="space-y-3">
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Display name"
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 8 characters)"
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#e5b567] px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-[#eec57d] disabled:opacity-60"
                >
                  {submitting ? "Creating account..." : "Create Registered Account"}
                </button>
              </form>
            )}

            {view === "guest" && (
              <form onSubmit={handleGuest} className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-300">
                  Start an anonymous authenticated session to join an invited
                  universe without sharing an email yet. You can upgrade to a
                  permanent account at any time while keeping all contributions.
                </p>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional guest name (e.g. Guest Explorer)"
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl border border-sky-400/45 bg-sky-400/18 px-4 py-2 text-sm font-semibold text-sky-100 hover:bg-sky-400/28 disabled:opacity-60"
                >
                  {submitting
                    ? "Starting guest session..."
                    : "Continue as Authenticated Guest"}
                </button>
              </form>
            )}

            {view === "recovery" && (
              <form onSubmit={handleRecovery} className="space-y-3">
                <p className="text-xs text-slate-300">
                  Enter your account email to receive a password recovery link.
                </p>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setView("signin");
                      resetMessages();
                    }}
                    className="rounded-xl border border-slate-400/20 px-3 py-2 text-xs text-slate-300 hover:text-slate-100"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 rounded-xl bg-[#e5b567] px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-[#eec57d] disabled:opacity-60"
                  >
                    {submitting ? "Sending..." : "Send Recovery Link"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
