import { useCallback, useMemo, useState } from "react";
import type { ExplorationChannel } from "./model";

export const CHANNEL_PALETTE_NAME = "Skyline Genesis";
export const DEFAULT_CHANNEL_PALETTE = { A: "#528FE5", B: "#D5AB49" } as const;
export interface ChannelPalette { A: string; B: string }
export interface IdentityPreferences {
  channelPalette: ChannelPalette;
  lockedMembershipIds: string[];
}
export interface PreferenceStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export const IDENTITY_STORAGE_WARNING = "Local identity preferences could not be saved or loaded. Locks and colors remain available for this session.";

export function normalizeChannelColor(value: unknown): string | null {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toUpperCase() : null;
}
export function normalizeIdentityPreferences(value: unknown): IdentityPreferences {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const palette = raw.channelPalette && typeof raw.channelPalette === "object" ? raw.channelPalette as Record<string, unknown> : {};
  return {
    channelPalette: { A: normalizeChannelColor(palette.A) ?? DEFAULT_CHANNEL_PALETTE.A, B: normalizeChannelColor(palette.B) ?? DEFAULT_CHANNEL_PALETTE.B },
    lockedMembershipIds: Array.isArray(raw.lockedMembershipIds) ? [...new Set(raw.lockedMembershipIds.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 3000))] : [],
  };
}
export function identityPreferenceStorageKey(participantId: string): string {
  return `amalgamator.identityPreferences.v1:${encodeURIComponent(participantId || "local-participant")}`;
}
function browserStorage(): PreferenceStorage {
  if (typeof window === "undefined") throw new Error("No browser storage");
  return window.localStorage;
}
export function loadIdentityPreferences(participantId: string, storage?: PreferenceStorage): { preferences: IdentityPreferences; warning: string | null } {
  try {
    if (!storage && typeof window === "undefined") return { preferences: normalizeIdentityPreferences(null), warning: null };
    const raw = (storage ?? browserStorage()).getItem(identityPreferenceStorageKey(participantId));
    return { preferences: normalizeIdentityPreferences(raw ? JSON.parse(raw) : null), warning: null };
  } catch { return { preferences: normalizeIdentityPreferences(null), warning: IDENTITY_STORAGE_WARNING }; }
}
export function saveIdentityPreferences(participantId: string, preferences: IdentityPreferences, storage?: PreferenceStorage): string | null {
  try {
    (storage ?? browserStorage()).setItem(identityPreferenceStorageKey(participantId), JSON.stringify(normalizeIdentityPreferences(preferences)));
    return null;
  } catch { return IDENTITY_STORAGE_WARNING; }
}
export function toggleMembershipLock(preferences: IdentityPreferences, membershipId: string): IdentityPreferences {
  const locked = new Set(preferences.lockedMembershipIds);
  if (locked.has(membershipId)) locked.delete(membershipId); else locked.add(membershipId);
  return { ...preferences, lockedMembershipIds: [...locked] };
}

/** Session cache is keyed by scope; an auth change never writes one user's preferences to another. */
export function useIdentityPreferences(participantId: string) {
  const loaded = useMemo(() => loadIdentityPreferences(participantId), [participantId]);
  const [sessions, setSessions] = useState<Record<string, { preferences: IdentityPreferences; warning: string | null }>>({});
  const current = sessions[participantId] ?? loaded;
  const update = useCallback((transform: (prev: IdentityPreferences) => IdentityPreferences) => {
    setSessions((prev) => {
      const preferences = transform((prev[participantId] ?? loaded).preferences);
      const warning = saveIdentityPreferences(participantId, preferences);
      return { ...prev, [participantId]: { preferences, warning } };
    });
  }, [participantId, loaded]);
  const toggleLock = useCallback((membershipId: string) => update((prev) => toggleMembershipLock(prev, membershipId)), [update]);
  const setChannelColor = useCallback((channel: ExplorationChannel, hex: string) => {
    const normalized = normalizeChannelColor(hex);
    if (normalized) update((prev) => ({ ...prev, channelPalette: { ...prev.channelPalette, [channel]: normalized } }));
  }, [update]);
  const resetChannelPalette = useCallback(() => update((prev) => ({ ...prev, channelPalette: { ...DEFAULT_CHANNEL_PALETTE } })), [update]);
  return { preferences: current.preferences, warning: current.warning, toggleLock, setChannelColor, resetChannelPalette };
}

/** Stable shade is keyed by ordinal, never animation angle or constituent array index. */
export function channelColorVariation(hex: string, ordinal: number): string {
  const color = normalizeChannelColor(hex) ?? DEFAULT_CHANNEL_PALETTE.A;
  if (!Number.isSafeInteger(ordinal) || ordinal <= 1) return color;
  // Alternate lighter/darker bounded shades. Identity text remains the primary distinction.
  const index = ordinal - 1;
  const amount = Math.min(0.38, 0.07 * Math.ceil(index / 2));
  const destination = index % 2 === 1 ? 255 : 0;
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(color.slice(offset, offset + 2), 16);
    return Math.round(value + (destination - value) * amount).toString(16).padStart(2, "0");
  });
  return `#${channels.join("")}`.toUpperCase();
}
