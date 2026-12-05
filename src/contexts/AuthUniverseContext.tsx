import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { buildLocalMigrationPayload } from "@/modules/migration";
import { isSupabaseConfigured } from "@/modules/supabase/client";
import {
  loadAudioEnabledPreference,
  playAcousticSignature,
  saveAudioEnabledPreference,
  unlockObservatoryAudio,
  type AcousticCue,
} from "@/modules/audio/acousticSignatures";
import {
  HEARTBEAT_RECONCILE_INTERVAL_MS,
  mergeHeartbeatEvents,
  pickNotificationSoundCue,
} from "@/modules/heartbeat";
import {
  acceptUniverseInvitation,
  approveSharedConceptualBirth,
  branchSharedAmalgamation,
  createPrivateUniverse,
  createUniverseInvitation,
  getAmalgamationBuzzDetail,
  getCanonicalBuzzSummary,
  getMyBranchCoverageSummaryRpc,
  getMyUniversePassportSummary,
  getSharedAmalgamationEvidence,
  getSharedAmalgamationById,
  getUniverseActivitySince,
  importHierarchicalConceptBankRpc,
  importLocalHistoryToUniverse,
  listMyUniverses,
  listSharedLineageVersions,
  listUniverseActivity,
  listUniverseBornConcepts,
  listUniverseConceptBanksRpc,
  listUniverseImportedConceptsRpc,
  listUniverseModerationAuditLog,
  markActivityEventsRead,
  moderateSharedContentItem,
  postSharedAmalgamationComment,
  proposeSharedAmalgamationName,
  recordSharedEncounter,
  reportSharedContentItem,
  reportSharedEvidence,
  resendSignupConfirmation,
  restoreSession,
  reverseConceptBankImportRpc,
  saveSharedPrivateNote,
  sendPasswordRecovery,
  signInAnonymously,
  signInRegistered,
  signOutAccount,
  signUpRegistered,
  submitSharedEvidence,
  submitSharedEvaluation,
  subscribeAuthChanges,
  subscribeUniverseHeartbeat,
  upgradeAnonymousAccount,
  upsertBranchBadgeConfigRpc,
  withdrawSharedProposedName,
  type SharedBankImportReceipt,
} from "@/modules/supabase/service";
import type {
  BankCoverageSummary,
  ImportedConceptBankRecord,
} from "@/modules/seed-engine/types";
import {
  computeSharedCanonicalKey,
  type AuthUserSummary,
  type ContentReportReason,
  type JoinUniverseResult,
  type LocalMigrationOptions,
  type LocalMigrationReceipt,
  type ModerationAuditEntry,
  type ModerationTargetType,
  type ParticipationState,
  type SharedActivityItem,
  type SharedAmalgamationBuzzDetail,
  type SharedBuzzSummary,
  type SharedEvidenceCollection,
  type SharedLineageVersionItem,
  type SharedResolvedAmalgamation,
  type SharedUniverse,
  type SignUpResult,
  type UniverseBornConceptItem,
  type UniverseInvitationResult,
  type UniversePassportSummary,
} from "@/modules/supabase/types";
import type {
  Concept,
  EncounterMode,
  EvaluationClassification,
  EvidenceDraftInput,
  EvidenceReportReason,
  LocalUniverseState,
  ProposedNextAction,
} from "@/modules/types";

const ACTIVE_SPACE_STORAGE_KEY = "amalgamator.activeSpace.v1";

interface ActiveSharedPointer {
  amalgamationId: string;
  versionId: string;
  canonicalConceptKey: string;
}

interface AuthUniverseContextValue {
  supabaseConfigured: boolean;
  authLoading: boolean;
  user: AuthUserSummary | null;
  /** True strictly when a valid Supabase auth session (access token) is active */
  hasActiveSession: boolean;
  /** Non-null after email/password signup when email confirmation is still pending */
  pendingEmailConfirmation: string | null;
  participationState: ParticipationState;
  universes: SharedUniverse[];
  activeSpace: "local" | string;
  activeUniverse: SharedUniverse | null;
  pendingInviteToken: string | null;
  clearPendingInviteToken: () => void;
  sharedBuzz: SharedBuzzSummary | null;
  sharedEvidence: SharedEvidenceCollection | null;
  sharedBuzzDetail: SharedAmalgamationBuzzDetail | null;
  universeBornConcepts: UniverseBornConceptItem[];
  sharedConceptBanks: ImportedConceptBankRecord[];
  sharedImportedConcepts: Concept[];
  sharedBranchCoverage: BankCoverageSummary[];
  moderationAuditLog: ModerationAuditEntry[];
  heartbeatStatus: "idle" | "live" | "polling";
  audioEnabled: boolean;
  toggleAudioEnabled: () => Promise<boolean>;
  latestDiscoveryBlip: {
    event: SharedActivityItem;
    cue: AcousticCue;
  } | null;
  dismissLatestDiscoveryBlip: () => void;
  activityEvents: SharedActivityItem[];
  unreadActivityCount: number;
  sharedLineage: SharedLineageVersionItem[];
  activeSharedPointer: ActiveSharedPointer | null;
  universePassport: UniversePassportSummary | null;
  // Auth operations
  signInGuest: (displayName?: string) => Promise<AuthUserSummary>;
  signUp: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<SignUpResult>;
  resendConfirmation: (email: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<AuthUserSummary>;
  upgradeGuest: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<{ user: AuthUserSummary; emailVerificationPending: boolean }>;
  requestPasswordReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  // Universe operations
  selectSpace: (space: "local" | string) => void;
  refreshUniverses: () => Promise<SharedUniverse[]>;
  createUniverse: (input: {
    name: string;
    description?: string;
  }) => Promise<SharedUniverse>;
  createInvitation: (input: {
    universeId: string;
    role?: "participant" | "administrator";
    maxUses?: number;
    expiresInHours?: number;
    label?: string;
  }) => Promise<UniverseInvitationResult>;
  joinByToken: (tokenOrUrl: string) => Promise<JoinUniverseResult>;
  // Shared activity & sync operations
  syncEncounterToActiveUniverse: (input: {
    conceptIds: string[];
    mode: EncounterMode;
    focusDisciplineId?: string | null;
    clientVisitKey?: string | null;
  }) => Promise<void>;
  syncEvaluationToActiveUniverse: (input: {
    conceptIds: string[];
    classification: EvaluationClassification;
    proposedAction?: ProposedNextAction;
    confidence?: number;
    rationale?: string;
    claimPioneer?: boolean;
  }) => Promise<{ evaluationId: string; pioneerRecorded: boolean } | null>;
  syncEvidenceToActiveUniverse: (input: {
    conceptIds: string[];
    evaluationId?: string | null;
    drafts: EvidenceDraftInput[];
  }) => Promise<number>;
  reportSharedEvidenceInUniverse: (input: {
    conceptIds: string[];
    evidenceId: string;
    reason: EvidenceReportReason;
    details?: string;
  }) => Promise<void>;
  syncBranchToActiveUniverse: (input: {
    parentConceptIds: string[];
    addedConceptId: string;
    role?: string;
    accretionReason?: string;
  }) => Promise<void>;
  syncPrivateNoteToActiveUniverse: (input: {
    conceptIds: string[];
    content: string;
    isInitialObservation: boolean;
  }) => Promise<void>;
  refreshBuzzForConcepts: (conceptIds: readonly string[]) => Promise<void>;
  refreshActivityAndLineage: () => Promise<void>;
  refreshUniversePassport: () => Promise<void>;
  refreshBuzzDetail: (amalgamationId?: string) => Promise<void>;
  refreshUniverseConcepts: () => Promise<UniverseBornConceptItem[]>;
  resolveSharedDeepLink: (
    universeId: string,
    amalgamationId: string
  ) => Promise<SharedResolvedAmalgamation>;
  proposeNameInUniverse: (input: {
    amalgamationId: string;
    proposedName: string;
    rationale?: string;
  }) => Promise<void>;
  withdrawNameInUniverse: (proposedNameId: string) => Promise<void>;
  postCommentInUniverse: (input: {
    amalgamationId: string;
    amalgamationVersionId?: string | null;
    body: string;
  }) => Promise<void>;
  approveBirthInUniverse: (input: {
    amalgamationId: string;
    acceptedNameId: string;
    definition: string;
    disciplineId?: string;
    governanceNote?: string;
  }) => Promise<{ alreadyBorn: boolean; acceptedName: string; bornConceptStableKey: string }>;
  reportContentInUniverse: (input: {
    targetType: ModerationTargetType;
    targetId: string;
    reason: ContentReportReason;
    details?: string;
  }) => Promise<void>;
  moderateContentInUniverse: (input: {
    targetType: ModerationTargetType;
    targetId: string;
    action: "quarantine" | "restore";
    reason?: string;
  }) => Promise<void>;
  refreshModerationAuditLog: () => Promise<void>;
  refreshSharedConceptBanks: () => Promise<void>;
  importSharedConceptBank: (input: {
    bankSlug: string;
    bankName: string;
    bankDescription?: string;
    sourceFilename: string;
    sourceSha256: string;
    sourceAttribution?: string;
    rightsSummary?: string;
    nodes: Array<{
      node_id: string;
      parent_id: string;
      name: string;
      type: "category" | "concept";
      definition?: string;
      source_url?: string;
      rights?: string;
      difficulty?: string;
      source_ref?: string;
    }>;
  }) => Promise<SharedBankImportReceipt>;
  reverseSharedConceptBank: (
    bankImportId: string,
    reason?: string
  ) => Promise<void>;
  upsertSharedBranchBadge: (input: {
    bankImportId: string;
    branchNodeKey: string;
    badgeSlug: string;
    badgeName: string;
    badgeDescription?: string;
    minDistinctConcepts: number;
    minCoverageRatio?: number | null;
    accentHex?: string;
    isActive?: boolean;
  }) => Promise<void>;
  markEventsRead: (eventIds: string[]) => Promise<void>;
  markAllActivityRead: () => Promise<void>;
  migrateLocalHistory: (
    localState: LocalUniverseState,
    universeId: string,
    options: LocalMigrationOptions
  ) => Promise<LocalMigrationReceipt>;
}

const AuthUniverseContext = createContext<AuthUniverseContextValue | null>(null);

function extractInviteTokenFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.includes("invite=")) {
      const url = new URL(
        trimmed.startsWith("http") ? trimmed : `https://local.invalid/?${trimmed.replace(/^\?/, "")}`
      );
      const token = url.searchParams.get("invite");
      if (token) return token.trim();
    }
  } catch {
    // Fall back to treating raw string as token
  }
  return trimmed;
}

export function AuthUniverseProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabaseConfigured = useMemo(() => isSupabaseConfigured(), []);
  const [authLoading, setAuthLoading] = useState(supabaseConfigured);
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [pendingEmailConfirmation, setPendingEmailConfirmation] = useState<
    string | null
  >(null);
  const [universes, setUniverses] = useState<SharedUniverse[]>([]);
  const [activeSpace, setActiveSpace] = useState<"local" | string>(() => {
    if (typeof window === "undefined") return "local";
    try {
      return window.localStorage.getItem(ACTIVE_SPACE_STORAGE_KEY) || "local";
    } catch {
      return "local";
    }
  });
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(
    () => {
      if (typeof window === "undefined") return null;
      const params = new URLSearchParams(window.location.search);
      return params.get("invite")?.trim() || null;
    }
  );
  const [sharedBuzz, setSharedBuzz] = useState<SharedBuzzSummary | null>(null);
  const [sharedEvidence, setSharedEvidence] =
    useState<SharedEvidenceCollection | null>(null);
  const [sharedBuzzDetail, setSharedBuzzDetail] =
    useState<SharedAmalgamationBuzzDetail | null>(null);
  const [universeBornConcepts, setUniverseBornConcepts] = useState<
    UniverseBornConceptItem[]
  >([]);
  const [sharedConceptBanks, setSharedConceptBanks] = useState<
    ImportedConceptBankRecord[]
  >([]);
  const [sharedImportedConcepts, setSharedImportedConcepts] = useState<
    Concept[]
  >([]);
  const [sharedBranchCoverage, setSharedBranchCoverage] = useState<
    BankCoverageSummary[]
  >([]);
  const [moderationAuditLog, setModerationAuditLog] = useState<
    ModerationAuditEntry[]
  >([]);
  const [heartbeatStatus, setHeartbeatStatus] = useState<
    "idle" | "live" | "polling"
  >("idle");
  const [audioEnabled, setAudioEnabled] = useState<boolean>(() =>
    loadAudioEnabledPreference()
  );
  const [latestDiscoveryBlip, setLatestDiscoveryBlip] = useState<{
    event: SharedActivityItem;
    cue: AcousticCue;
  } | null>(null);
  const [activityEvents, setActivityEvents] = useState<SharedActivityItem[]>(
    []
  );
  const [sharedLineage, setSharedLineage] = useState<SharedLineageVersionItem[]>(
    []
  );
  const [activeSharedPointer, setActiveSharedPointer] =
    useState<ActiveSharedPointer | null>(null);
  const [universePassport, setUniversePassport] =
    useState<UniversePassportSummary | null>(null);

  const versionCacheRef = useRef<Map<string, ActiveSharedPointer>>(new Map());
  const heartbeatCursorRef = useRef<string | null>(null);
  const heartbeatHydratedRef = useRef<boolean>(false);
  const notifiedEventIdsRef = useRef<Set<string>>(new Set());
  const audioEnabledRef = useRef<boolean>(audioEnabled);
  useEffect(() => {
    audioEnabledRef.current = audioEnabled;
  }, [audioEnabled]);
  const hasActiveSession = Boolean(supabaseConfigured && user);

  const activeUniverse = useMemo(() => {
    if (!hasActiveSession || activeSpace === "local") return null;
    return universes.find((u) => u.id === activeSpace) ?? null;
  }, [hasActiveSession, activeSpace, universes]);

  const participationState: ParticipationState = useMemo(() => {
    if (!hasActiveSession || !user) return "local_only";
    return user.participationState;
  }, [hasActiveSession, user]);

  const clearPendingInviteToken = useCallback(() => {
    setPendingInviteToken(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("invite")) {
        url.searchParams.delete("invite");
        window.history.replaceState({}, "", url.toString());
      }
    }
  }, []);

  const selectSpace = useCallback((space: "local" | string) => {
    setActiveSpace(space);
    setSharedBuzz(null);
    setSharedEvidence(null);
    setSharedBuzzDetail(null);
    setActiveSharedPointer(null);
    setUniverseBornConcepts([]);
    setSharedConceptBanks([]);
    setSharedImportedConcepts([]);
    setSharedBranchCoverage([]);
    setModerationAuditLog([]);
    setLatestDiscoveryBlip(null);
    heartbeatCursorRef.current = null;
    heartbeatHydratedRef.current = false;
    notifiedEventIdsRef.current.clear();
    versionCacheRef.current.clear();
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(ACTIVE_SPACE_STORAGE_KEY, space);
      } catch {
        // ignore storage restrictions
      }
    }
  }, []);

  const refreshUniverses = useCallback(async () => {
    if (!supabaseConfigured || !hasActiveSession) return [];
    const list = await listMyUniverses();
    setUniverses(list);
    if (activeSpace !== "local" && !list.some((u) => u.id === activeSpace)) {
      selectSpace("local");
    }
    return list;
  }, [supabaseConfigured, hasActiveSession, activeSpace, selectSpace]);

  // Initial session restoration + live auth subscription
  useEffect(() => {
    if (!supabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    let cancelled = false;
    restoreSession()
      .then((u) => {
        if (!cancelled) {
          setUser(u);
          setAuthLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setAuthLoading(false);
      });

    const unsub = subscribeAuthChanges((nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        setPendingEmailConfirmation(null);
      }
      if (!nextUser) {
        setUniverses([]);
        setActivityEvents([]);
        setSharedLineage([]);
        setSharedBuzz(null);
        setSharedEvidence(null);
        setUniversePassport(null);
        selectSpace("local");
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [supabaseConfigured, selectSpace]);

  // Fetch member universes whenever authenticated user changes
  useEffect(() => {
    if (!user || !supabaseConfigured) {
      setUniverses([]);
      return;
    }
    refreshUniverses().catch(() => {
      // Errors surfaced when user explicitly interacts with universe modal
    });
  }, [user?.id, supabaseConfigured]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshActivityAndLineage = useCallback(async () => {
    if (!hasActiveSession || !user || !activeUniverse) {
      setActivityEvents([]);
      setSharedLineage([]);
      setUniversePassport(null);
      setUniverseBornConcepts([]);
      setSharedConceptBanks([]);
      setSharedImportedConcepts([]);
      setSharedBranchCoverage([]);
      return;
    }
    const [
      heartbeatBatch,
      lineage,
      passport,
      bornConcepts,
      importedBanks,
      importedConcepts,
      branchCov,
    ] = await Promise.all([
      getUniverseActivitySince(activeUniverse.id, null, 60).catch(() => null),
      listSharedLineageVersions(activeUniverse.id),
      getMyUniversePassportSummary(activeUniverse.id).catch(() => null),
      listUniverseBornConcepts(activeUniverse.id).catch(() => []),
      listUniverseConceptBanksRpc(activeUniverse.id, true).catch(() => []),
      listUniverseImportedConceptsRpc(activeUniverse.id).catch(() => []),
      getMyBranchCoverageSummaryRpc(activeUniverse.id).catch(() => []),
    ]);
    if (heartbeatBatch) {
      setActivityEvents(heartbeatBatch.events);
      heartbeatCursorRef.current = heartbeatBatch.latestServerTs;
      if (!heartbeatHydratedRef.current) {
        for (const ev of heartbeatBatch.events) {
          notifiedEventIdsRef.current.add(ev.id);
        }
        heartbeatHydratedRef.current = true;
      }
    } else {
      const fallbackEvents = await listUniverseActivity(activeUniverse.id, user.id);
      setActivityEvents(fallbackEvents);
    }
    setSharedLineage(lineage);
    setUniversePassport(passport);
    setUniverseBornConcepts(bornConcepts);
    setSharedConceptBanks(importedBanks);
    setSharedImportedConcepts(importedConcepts);
    setSharedBranchCoverage(branchCov);
  }, [hasActiveSession, user, activeUniverse]);

  const reconcileHeartbeat = useCallback(async () => {
    if (!hasActiveSession || !user || !activeUniverse) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }
    const batch = await getUniverseActivitySince(
      activeUniverse.id,
      heartbeatHydratedRef.current ? heartbeatCursorRef.current : null,
      50
    ).catch(() => null);
    if (!batch) return;

    setActivityEvents((prev) => {
      const { merged, newlyAdded, latestServerTs } = mergeHeartbeatEvents(
        prev,
        batch.events
      );
      if (latestServerTs) {
        heartbeatCursorRef.current = latestServerTs;
      }
      if (!heartbeatHydratedRef.current) {
        for (const ev of merged) {
          notifiedEventIdsRef.current.add(ev.id);
        }
        heartbeatHydratedRef.current = true;
      } else if (newlyAdded.length > 0) {
        const { cue, leadEvent } = pickNotificationSoundCue(
          newlyAdded,
          user.id,
          notifiedEventIdsRef.current
        );
        for (const ev of newlyAdded) {
          notifiedEventIdsRef.current.add(ev.id);
        }
        if (leadEvent) {
          setLatestDiscoveryBlip({ event: leadEvent, cue });
          if (cue !== "silent") {
            playAcousticSignature(cue, {
              enabled: audioEnabledRef.current,
            }).catch(() => {});
          }
          if (leadEvent.eventType === "conceptual_birth") {
            listUniverseBornConcepts(activeUniverse.id)
              .then(setUniverseBornConcepts)
              .catch(() => {});
          }
        }
      }
      return merged;
    });
  }, [hasActiveSession, user, activeUniverse]);

  // Workstream B02: Live Intellectual Heartbeat (Supabase Realtime + ~10s active reconciliation)
  useEffect(() => {
    if (!hasActiveSession || !user || !activeUniverse) {
      setHeartbeatStatus("idle");
      return;
    }

    setHeartbeatStatus("polling");
    const unsubRealtime = subscribeUniverseHeartbeat(
      activeUniverse.id,
      () => {
        reconcileHeartbeat().catch(() => {});
      },
      (status) => {
        if (status === "SUBSCRIBED") {
          setHeartbeatStatus("live");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setHeartbeatStatus("polling");
        }
      }
    );

    const timer = window.setInterval(() => {
      reconcileHeartbeat().catch(() => {});
    }, HEARTBEAT_RECONCILE_INTERVAL_MS);

    const onWake = () => {
      if (document.visibilityState === "visible") {
        reconcileHeartbeat().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", onWake);

    return () => {
      unsubRealtime();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", onWake);
    };
  }, [hasActiveSession, user?.id, activeUniverse?.id, reconcileHeartbeat]);

  const toggleAudioEnabled = useCallback(async () => {
    const next = !audioEnabledRef.current;
    setAudioEnabled(next);
    saveAudioEnabledPreference(next);
    if (next) {
      await unlockObservatoryAudio();
    }
    return next;
  }, []);

  const dismissLatestDiscoveryBlip = useCallback(() => {
    setLatestDiscoveryBlip(null);
  }, []);

  const refreshBuzzDetail = useCallback(
    async (amalgamationId?: string) => {
      const targetAmalgId = amalgamationId ?? activeSharedPointer?.amalgamationId;
      if (!hasActiveSession || !user || !activeUniverse || !targetAmalgId) {
        setSharedBuzzDetail(null);
        return;
      }
      const detail = await getAmalgamationBuzzDetail(
        activeUniverse.id,
        targetAmalgId
      ).catch(() => null);
      setSharedBuzzDetail(detail);
    },
    [hasActiveSession, user, activeUniverse, activeSharedPointer?.amalgamationId]
  );

  const refreshUniverseConcepts = useCallback(async () => {
    if (!hasActiveSession || !user || !activeUniverse) {
      setUniverseBornConcepts([]);
      return [];
    }
    const items = await listUniverseBornConcepts(activeUniverse.id).catch(
      () => []
    );
    setUniverseBornConcepts(items);
    return items;
  }, [hasActiveSession, user, activeUniverse]);

  const resolveSharedDeepLink = useCallback(
    async (universeId: string, amalgamationId: string) => {
      if (!hasActiveSession || !user) {
        throw new Error(
          "Sign in to open a shared universe amalgamation link."
        );
      }
      return getSharedAmalgamationById(universeId, amalgamationId);
    },
    [hasActiveSession, user]
  );

  const proposeNameInUniverse = useCallback(
    async (input: {
      amalgamationId: string;
      proposedName: string;
      rationale?: string;
    }) => {
      if (!activeUniverse) return;
      await proposeSharedAmalgamationName({
        universeId: activeUniverse.id,
        amalgamationId: input.amalgamationId,
        proposedName: input.proposedName,
        rationale: input.rationale,
      });
      await Promise.all([
        refreshBuzzDetail(input.amalgamationId),
        reconcileHeartbeat(),
      ]);
    },
    [activeUniverse, refreshBuzzDetail, reconcileHeartbeat]
  );

  const withdrawNameInUniverse = useCallback(
    async (proposedNameId: string) => {
      if (!activeUniverse) return;
      await withdrawSharedProposedName(activeUniverse.id, proposedNameId);
      await refreshBuzzDetail();
    },
    [activeUniverse, refreshBuzzDetail]
  );

  const postCommentInUniverse = useCallback(
    async (input: {
      amalgamationId: string;
      amalgamationVersionId?: string | null;
      body: string;
    }) => {
      if (!activeUniverse) return;
      await postSharedAmalgamationComment({
        universeId: activeUniverse.id,
        amalgamationId: input.amalgamationId,
        amalgamationVersionId: input.amalgamationVersionId,
        body: input.body,
      });
      await Promise.all([
        refreshBuzzDetail(input.amalgamationId),
        reconcileHeartbeat(),
      ]);
    },
    [activeUniverse, refreshBuzzDetail, reconcileHeartbeat]
  );

  const approveBirthInUniverse = useCallback(
    async (input: {
      amalgamationId: string;
      acceptedNameId: string;
      definition: string;
      disciplineId?: string;
      governanceNote?: string;
    }) => {
      if (!activeUniverse) {
        throw new Error("No active shared universe selected.");
      }
      const res = await approveSharedConceptualBirth({
        universeId: activeUniverse.id,
        amalgamationId: input.amalgamationId,
        acceptedNameId: input.acceptedNameId,
        definition: input.definition,
        disciplineId: input.disciplineId,
        governanceNote: input.governanceNote,
      });
      await Promise.all([
        refreshBuzzDetail(input.amalgamationId),
        refreshUniverseConcepts(),
        refreshActivityAndLineage(),
      ]);
      if (!res.alreadyBorn) {
        playAcousticSignature("birth", {
          enabled: audioEnabledRef.current,
        }).catch(() => {});
      }
      return {
        alreadyBorn: res.alreadyBorn,
        acceptedName: res.acceptedName,
        bornConceptStableKey: res.bornConceptStableKey,
      };
    },
    [
      activeUniverse,
      refreshBuzzDetail,
      refreshUniverseConcepts,
      refreshActivityAndLineage,
    ]
  );

  const reportContentInUniverse = useCallback(
    async (input: {
      targetType: ModerationTargetType;
      targetId: string;
      reason: ContentReportReason;
      details?: string;
    }) => {
      if (!activeUniverse) return;
      await reportSharedContentItem({
        universeId: activeUniverse.id,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details,
      });
      await refreshBuzzDetail();
    },
    [activeUniverse, refreshBuzzDetail]
  );

  const moderateContentInUniverse = useCallback(
    async (input: {
      targetType: ModerationTargetType;
      targetId: string;
      action: "quarantine" | "restore";
      reason?: string;
    }) => {
      if (!activeUniverse) return;
      await moderateSharedContentItem({
        universeId: activeUniverse.id,
        targetType: input.targetType,
        targetId: input.targetId,
        action: input.action,
        reason: input.reason,
      });
      await Promise.all([
        refreshBuzzDetail(),
        listUniverseModerationAuditLog(activeUniverse.id)
          .then(setModerationAuditLog)
          .catch(() => {}),
      ]);
    },
    [activeUniverse, refreshBuzzDetail]
  );

  const refreshModerationAuditLog = useCallback(async () => {
    if (!activeUniverse) {
      setModerationAuditLog([]);
      return;
    }
    const logs = await listUniverseModerationAuditLog(activeUniverse.id).catch(
      () => []
    );
    setModerationAuditLog(logs);
  }, [activeUniverse]);

  const refreshUniversePassport = useCallback(async () => {
    if (!hasActiveSession || !user || !activeUniverse) {
      setUniversePassport(null);
      return;
    }
    const passport = await getMyUniversePassportSummary(
      activeUniverse.id
    ).catch(() => null);
    setUniversePassport(passport);
  }, [hasActiveSession, user, activeUniverse]);

  // Refresh activity center & shared lineage when switching into a shared universe
  useEffect(() => {
    if (!user || !activeUniverse) {
      setActivityEvents([]);
      setSharedLineage([]);
      setSharedBuzz(null);
      setSharedEvidence(null);
      return;
    }
    refreshActivityAndLineage().catch(() => {});
  }, [user?.id, activeUniverse?.id, refreshActivityAndLineage]);

  const unreadActivityCount = useMemo(
    () =>
      activityEvents.filter(
        (ev) => !ev.isRead && ev.actorUserId !== user?.id
      ).length,
    [activityEvents, user?.id]
  );

  // Auth wrappers
  const signInGuest = useCallback(async (displayName?: string) => {
    const u = await signInAnonymously(displayName);
    setUser(u);
    setPendingEmailConfirmation(null);
    return u;
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const res = await signUpRegistered(email, password, displayName);
      if (res.sessionActive && res.user) {
        setUser(res.user);
        setPendingEmailConfirmation(null);
      } else {
        // Never mark participant as signed-in Registered while email confirmation is pending
        setUser(null);
        setPendingEmailConfirmation(
          res.pendingEmail ?? email.trim().toLowerCase()
        );
      }
      return res;
    },
    []
  );

  const resendConfirmation = useCallback(async (email: string) => {
    await resendSignupConfirmation(email);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const u = await signInRegistered(email, password);
    setUser(u);
    setPendingEmailConfirmation(null);
    return u;
  }, []);

  const upgradeGuest = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const res = await upgradeAnonymousAccount(email, password, displayName);
      setUser(res.user);
      return res;
    },
    []
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    await sendPasswordRecovery(email);
  }, []);

  const signOut = useCallback(async () => {
    await signOutAccount();
    setUser(null);
    setPendingEmailConfirmation(null);
    setUniverses([]);
    setActivityEvents([]);
    setSharedLineage([]);
    setSharedBuzz(null);
    setSharedEvidence(null);
    setUniversePassport(null);
    selectSpace("local");
  }, [selectSpace]);

  // Universe wrappers
  const createUniverse = useCallback(
    async (input: { name: string; description?: string }) => {
      if (!hasActiveSession || !user) {
        throw new Error(
          "Please sign in with an active session (and confirm your email if pending) before creating a shared universe."
        );
      }
      const created = await createPrivateUniverse(input);
      setUniverses((prev) => [created, ...prev.filter((u) => u.id !== created.id)]);
      selectSpace(created.id);
      return created;
    },
    [hasActiveSession, user, selectSpace]
  );

  const createInvitation = useCallback(
    async (input: {
      universeId: string;
      role?: "participant" | "administrator";
      maxUses?: number;
      expiresInHours?: number;
      label?: string;
    }) => {
      if (!hasActiveSession || !user) {
        throw new Error(
          "An active authenticated session is required to create universe invitations."
        );
      }
      return createUniverseInvitation(input);
    },
    [hasActiveSession, user]
  );

  const joinByToken = useCallback(
    async (tokenOrUrl: string) => {
      if (!hasActiveSession || !user) {
        throw new Error(
          "Please sign in or start an authenticated guest session before joining a shared universe."
        );
      }
      const token = extractInviteTokenFromInput(tokenOrUrl);
      if (!token) throw new Error("Please enter a valid invitation code or link.");
      const res = await acceptUniverseInvitation(token);
      clearPendingInviteToken();
      await refreshUniverses();
      selectSpace(res.universeId);
      return res;
    },
    [hasActiveSession, user, clearPendingInviteToken, refreshUniverses, selectSpace]
  );

  // Shared Buzz + Sync helpers
  const refreshBuzzForConcepts = useCallback(
    async (conceptIds: readonly string[]) => {
      if (!user || !activeUniverse || conceptIds.length < 2) {
        setSharedBuzz(null);
        setSharedEvidence(null);
        return;
      }
      const key = computeSharedCanonicalKey(conceptIds);
      const [summary, evidenceCol] = await Promise.all([
        getCanonicalBuzzSummary(activeUniverse.id, key),
        getSharedAmalgamationEvidence(activeUniverse.id, key).catch(() => null),
      ]);
      setSharedBuzz(summary);
      setSharedEvidence(evidenceCol);
    },
    [user, activeUniverse]
  );

  const ensureSharedEncounterPointer = useCallback(
    async (
      conceptIds: string[],
      mode: EncounterMode = "random",
      focusDisciplineId?: string | null,
      clientVisitKey?: string | null
    ): Promise<ActiveSharedPointer | null> => {
      if (!hasActiveSession || !user || !activeUniverse || conceptIds.length < 2) return null;
      const key = computeSharedCanonicalKey(conceptIds);
      const cacheKey = `${activeUniverse.id}::${key}`;
      const cached = versionCacheRef.current.get(cacheKey);
      if (cached && !clientVisitKey) {
        setActiveSharedPointer(cached);
        return cached;
      }
      const receipt = await recordSharedEncounter({
        universeId: activeUniverse.id,
        conceptStableKeys: conceptIds,
        mode,
        focusDisciplineId,
        clientVisitKey,
      });
      const pointer: ActiveSharedPointer = {
        amalgamationId: receipt.amalgamationId,
        versionId: receipt.amalgamationVersionId,
        canonicalConceptKey: receipt.canonicalConceptKey,
      };
      versionCacheRef.current.set(cacheKey, pointer);
      setActiveSharedPointer(pointer);
      return pointer;
    },
    [hasActiveSession, user, activeUniverse]
  );

  const syncEncounterToActiveUniverse = useCallback(
    async (input: {
      conceptIds: string[];
      mode: EncounterMode;
      focusDisciplineId?: string | null;
      clientVisitKey?: string | null;
    }) => {
      if (!hasActiveSession || !user || !activeUniverse) return;
      const ptr = await ensureSharedEncounterPointer(
        input.conceptIds,
        input.mode,
        input.focusDisciplineId,
        input.clientVisitKey
      );
      await Promise.all([
        refreshBuzzForConcepts(input.conceptIds),
        ptr ? refreshBuzzDetail(ptr.amalgamationId) : Promise.resolve(),
      ]);
    },
    [
      hasActiveSession,
      user,
      activeUniverse,
      ensureSharedEncounterPointer,
      refreshBuzzForConcepts,
      refreshBuzzDetail,
    ]
  );

  const syncEvaluationToActiveUniverse = useCallback(
    async (input: {
      conceptIds: string[];
      classification: EvaluationClassification;
      proposedAction?: ProposedNextAction;
      confidence?: number;
      rationale?: string;
      claimPioneer?: boolean;
    }) => {
      if (!user || !activeUniverse) return null;
      const ptr = await ensureSharedEncounterPointer(input.conceptIds);
      if (!ptr) return null;
      const receipt = await submitSharedEvaluation({
        universeId: activeUniverse.id,
        amalgamationVersionId: ptr.versionId,
        assessment: input.classification,
        nextDirection: input.proposedAction ?? null,
        confidence: input.confidence ?? null,
        rationale: input.rationale ?? null,
        claimPioneer: Boolean(input.claimPioneer),
      });
      await Promise.all([
        refreshBuzzForConcepts(input.conceptIds),
        refreshBuzzDetail(ptr.amalgamationId),
        refreshActivityAndLineage(),
      ]);
      return {
        evaluationId: receipt.evaluationId,
        pioneerRecorded: receipt.pioneerRecorded,
      };
    },
    [
      user,
      activeUniverse,
      ensureSharedEncounterPointer,
      refreshBuzzForConcepts,
      refreshBuzzDetail,
      refreshActivityAndLineage,
    ]
  );

  const syncEvidenceToActiveUniverse = useCallback(
    async (input: {
      conceptIds: string[];
      evaluationId?: string | null;
      drafts: EvidenceDraftInput[];
    }) => {
      if (!user || !activeUniverse || input.drafts.length === 0) return 0;
      const ptr = await ensureSharedEncounterPointer(input.conceptIds);
      if (!ptr) return 0;
      for (const draft of input.drafts) {
        await submitSharedEvidence({
          universeId: activeUniverse.id,
          amalgamationVersionId: ptr.versionId,
          evaluationId: input.evaluationId ?? null,
          draft,
        });
      }
      await refreshBuzzForConcepts(input.conceptIds);
      return input.drafts.length;
    },
    [user, activeUniverse, ensureSharedEncounterPointer, refreshBuzzForConcepts]
  );

  const reportSharedEvidenceInUniverse = useCallback(
    async (input: {
      conceptIds: string[];
      evidenceId: string;
      reason: EvidenceReportReason;
      details?: string;
    }) => {
      if (!user || !activeUniverse) return;
      await reportSharedEvidence({
        universeId: activeUniverse.id,
        evidenceId: input.evidenceId,
        reason: input.reason,
        details: input.details,
      });
      await refreshBuzzForConcepts(input.conceptIds);
    },
    [user, activeUniverse, refreshBuzzForConcepts]
  );

  const syncBranchToActiveUniverse = useCallback(
    async (input: {
      parentConceptIds: string[];
      addedConceptId: string;
      role?: string;
      accretionReason?: string;
    }) => {
      if (!user || !activeUniverse) return;
      const parentPtr = await ensureSharedEncounterPointer(
        input.parentConceptIds
      );
      if (!parentPtr) return;
      const receipt = await branchSharedAmalgamation({
        universeId: activeUniverse.id,
        parentVersionId: parentPtr.versionId,
        addedConceptStableKey: input.addedConceptId,
        role: input.role ?? null,
        accretionReason: input.accretionReason ?? null,
      });
      const childPointer: ActiveSharedPointer = {
        amalgamationId: receipt.amalgamationId,
        versionId: receipt.amalgamationVersionId,
        canonicalConceptKey: receipt.canonicalConceptKey,
      };
      versionCacheRef.current.set(
        `${activeUniverse.id}::${receipt.canonicalConceptKey}`,
        childPointer
      );
      setActiveSharedPointer(childPointer);
      await Promise.all([
        refreshBuzzForConcepts([
          ...input.parentConceptIds,
          input.addedConceptId,
        ]),
        refreshActivityAndLineage(),
      ]);
    },
    [
      user,
      activeUniverse,
      ensureSharedEncounterPointer,
      refreshBuzzForConcepts,
      refreshActivityAndLineage,
    ]
  );

  const syncPrivateNoteToActiveUniverse = useCallback(
    async (input: {
      conceptIds: string[];
      content: string;
      isInitialObservation: boolean;
    }) => {
      if (!user || !activeUniverse) return;
      const ptr = await ensureSharedEncounterPointer(input.conceptIds);
      if (!ptr) return;
      await saveSharedPrivateNote({
        universeId: activeUniverse.id,
        amalgamationId: ptr.amalgamationId,
        amalgamationVersionId: ptr.versionId,
        canonicalConceptKey: ptr.canonicalConceptKey,
        authorUserId: user.id,
        kind: input.isInitialObservation ? "initial_observation" : "follow_up",
        body: input.content,
        visibility: "private",
      });
      await refreshBuzzForConcepts(input.conceptIds);
    },
    [user, activeUniverse, ensureSharedEncounterPointer, refreshBuzzForConcepts]
  );

  const markEventsRead = useCallback(
    async (eventIds: string[]) => {
      if (!activeUniverse || eventIds.length === 0) return;
      await markActivityEventsRead(activeUniverse.id, eventIds);
      const idSet = new Set(eventIds);
      setActivityEvents((prev) =>
        prev.map((ev) => (idSet.has(ev.id) ? { ...ev, isRead: true } : ev))
      );
    },
    [activeUniverse]
  );

  const markAllActivityRead = useCallback(async () => {
    const unreadIds = activityEvents
      .filter((ev) => !ev.isRead && ev.actorUserId !== user?.id)
      .map((ev) => ev.id);
    if (unreadIds.length > 0) {
      await markEventsRead(unreadIds);
    }
  }, [activityEvents, user?.id, markEventsRead]);

  const migrateLocalHistory = useCallback(
    async (
      localState: LocalUniverseState,
      universeId: string,
      options: LocalMigrationOptions
    ) => {
      const payload = buildLocalMigrationPayload(localState, options);
      const receipt = await importLocalHistoryToUniverse(universeId, payload);
      await refreshActivityAndLineage();
      return receipt;
    },
    [refreshActivityAndLineage]
  );

  const refreshSharedConceptBanks = useCallback(async () => {
    if (!hasActiveSession || !user || !activeUniverse) {
      setSharedConceptBanks([]);
      setSharedImportedConcepts([]);
      setSharedBranchCoverage([]);
      return;
    }
    const [banks, concepts, coverage] = await Promise.all([
      listUniverseConceptBanksRpc(activeUniverse.id, true).catch(() => []),
      listUniverseImportedConceptsRpc(activeUniverse.id).catch(() => []),
      getMyBranchCoverageSummaryRpc(activeUniverse.id).catch(() => []),
    ]);
    setSharedConceptBanks(banks);
    setSharedImportedConcepts(concepts);
    setSharedBranchCoverage(coverage);
  }, [hasActiveSession, user, activeUniverse]);

  const importSharedConceptBank = useCallback(
    async (input: {
      bankSlug: string;
      bankName: string;
      bankDescription?: string;
      sourceFilename: string;
      sourceSha256: string;
      sourceAttribution?: string;
      rightsSummary?: string;
      nodes: Array<{
        node_id: string;
        parent_id: string;
        name: string;
        type: "category" | "concept";
        definition?: string;
        source_url?: string;
        rights?: string;
        difficulty?: string;
        source_ref?: string;
      }>;
    }) => {
      if (!hasActiveSession || !user || !activeUniverse) {
        throw new Error("Join or select a shared universe before importing.");
      }
      const receipt = await importHierarchicalConceptBankRpc({
        universeId: activeUniverse.id,
        ...input,
      });
      await refreshSharedConceptBanks();
      return receipt;
    },
    [hasActiveSession, user, activeUniverse, refreshSharedConceptBanks]
  );

  const reverseSharedConceptBank = useCallback(
    async (bankImportId: string, reason?: string) => {
      if (!hasActiveSession || !user || !activeUniverse) {
        throw new Error("Select a shared universe before reversing an import.");
      }
      await reverseConceptBankImportRpc(bankImportId, reason);
      await refreshSharedConceptBanks();
    },
    [hasActiveSession, user, activeUniverse, refreshSharedConceptBanks]
  );

  const upsertSharedBranchBadge = useCallback(
    async (input: {
      bankImportId: string;
      branchNodeKey: string;
      badgeSlug: string;
      badgeName: string;
      badgeDescription?: string;
      minDistinctConcepts: number;
      minCoverageRatio?: number | null;
      accentHex?: string;
      isActive?: boolean;
    }) => {
      if (!hasActiveSession || !user || !activeUniverse) {
        throw new Error("Select a shared universe to configure branch badges.");
      }
      await upsertBranchBadgeConfigRpc({
        universeId: activeUniverse.id,
        ...input,
      });
      await refreshSharedConceptBanks();
    },
    [hasActiveSession, user, activeUniverse, refreshSharedConceptBanks]
  );

  const value: AuthUniverseContextValue = {
    supabaseConfigured,
    authLoading,
    user,
    hasActiveSession,
    pendingEmailConfirmation,
    participationState,
    universes,
    activeSpace,
    activeUniverse,
    pendingInviteToken,
    clearPendingInviteToken,
    sharedBuzz,
    sharedEvidence,
    sharedBuzzDetail,
    universeBornConcepts,
    sharedConceptBanks,
    sharedImportedConcepts,
    sharedBranchCoverage,
    moderationAuditLog,
    heartbeatStatus,
    audioEnabled,
    toggleAudioEnabled,
    latestDiscoveryBlip,
    dismissLatestDiscoveryBlip,
    activityEvents,
    unreadActivityCount,
    sharedLineage,
    activeSharedPointer,
    universePassport,
    signInGuest,
    signUp,
    resendConfirmation,
    signIn,
    upgradeGuest,
    requestPasswordReset,
    signOut,
    selectSpace,
    refreshUniverses,
    createUniverse,
    createInvitation,
    joinByToken,
    syncEncounterToActiveUniverse,
    syncEvaluationToActiveUniverse,
    syncEvidenceToActiveUniverse,
    reportSharedEvidenceInUniverse,
    syncBranchToActiveUniverse,
    syncPrivateNoteToActiveUniverse,
    refreshBuzzForConcepts,
    refreshActivityAndLineage,
    refreshUniversePassport,
    refreshBuzzDetail,
    refreshUniverseConcepts,
    resolveSharedDeepLink,
    proposeNameInUniverse,
    withdrawNameInUniverse,
    postCommentInUniverse,
    approveBirthInUniverse,
    reportContentInUniverse,
    moderateContentInUniverse,
    refreshModerationAuditLog,
    refreshSharedConceptBanks,
    importSharedConceptBank,
    reverseSharedConceptBank,
    upsertSharedBranchBadge,
    markEventsRead,
    markAllActivityRead,
    migrateLocalHistory,
  };

  return (
    <AuthUniverseContext.Provider value={value}>
      {children}
    </AuthUniverseContext.Provider>
  );
}

export function useAuthUniverse(): AuthUniverseContextValue {
  const ctx = useContext(AuthUniverseContext);
  if (!ctx) {
    throw new Error(
      "useAuthUniverse must be used within an AuthUniverseProvider"
    );
  }
  return ctx;
}
