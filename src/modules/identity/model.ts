import type { AmalgamationVersion, Concept } from "../types";
import type { SideTargetConfig } from "../exploration";
import type { ImportedConceptBankRecord } from "../seed-engine";
import { SEED_BANK_INFO } from "../concept-banks";

export type ExplorationChannel = "A" | "B";
export interface ConstituentIdentity {
  /** Local membership identity, independent of canonical concept/configuration IDs. */
  id: string;
  label: string;
  channel: ExplorationChannel;
  ordinal: number;
  provenance: {
    known: boolean;
    bankId?: string;
    bankName?: string;
    bankVersion?: string;
    branchKey?: string;
    branchLabel?: string;
  };
}
export interface IdentityAssignment { channel: ExplorationChannel; ordinal: number }

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() && value.length <= 1000 ? value.trim() : undefined;

/** Local hydration preserves unknown fields; validate them before use. Never infer history's source. */
export function validateConstituentIdentity(value: unknown): ConstituentIdentity | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const id = text(item.id);
  const channel = item.channel;
  const ordinal = item.ordinal;
  if (!id || (channel !== "A" && channel !== "B") || !Number.isSafeInteger(ordinal) || (ordinal as number) < 1) return null;
  if (item.label !== `${channel}${ordinal}`) return null;
  const raw = item.provenance;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  // A claimed known source without a bank identifier is not recovered provenance.
  const bankId = text(p.bankId);
  const provenance: ConstituentIdentity["provenance"] = p.known === true && bankId
    ? { known: true, bankId } : { known: false };
  if (provenance.known) {
    for (const key of ["bankName", "bankVersion", "branchKey", "branchLabel"] as const) {
      const field = text(p[key]);
      if (field) provenance[key] = field;
    }
  }
  return { id, label: `${channel}${ordinal}`, channel, ordinal: ordinal as number, provenance };
}

export function cloneIdentity(identity: ConstituentIdentity): ConstituentIdentity {
  return { ...identity, provenance: { ...identity.provenance } };
}

/**
 * Returns conceptId -> identity for a version. Missing root labels use sorted concept IDs,
 * not array positions; missing child introductions use the next A ordinal. Ancestral
 * memberships win over later contradictory records for a retained concept. No records mutate.
 */
export function resolveConstituentIdentities(
  version: AmalgamationVersion | null | undefined,
  allVersions: readonly AmalgamationVersion[] = []
): Map<string, ConstituentIdentity> {
  if (!version) return new Map();
  const byId = new Map(allVersions.map((v) => [v.id, v]));
  byId.set(version.id, version);
  const chain: AmalgamationVersion[] = [];
  const visited = new Set<string>();
  let current: AmalgamationVersion | undefined = version;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.unshift(current);
    const parent: AmalgamationVersion | undefined = current.parentVersionId ? byId.get(current.parentVersionId) : undefined;
    current = parent?.amalgamationId === version.amalgamationId ? parent : undefined;
  }
  const remembered = new Map<string, ConstituentIdentity>();
  const usedIds = new Set<string>();
  const high = { A: 0, B: 0 };
  for (const [depth, record] of chain.entries()) {
    const sorted = [...record.constituents].sort((a, b) => a.conceptId.localeCompare(b.conceptId));
    const occupied = new Set<string>();
    for (const c of sorted) {
      const prior = remembered.get(c.conceptId);
      if (prior) occupied.add(prior.label);
    }
    // Preserve valid explicit data before deriving missing memberships.
    for (const c of sorted) {
      if (remembered.has(c.conceptId)) continue;
      const valid = validateConstituentIdentity(c.identity);
      if (valid && !usedIds.has(valid.id) && !occupied.has(valid.label)) {
        remembered.set(c.conceptId, valid);
        occupied.add(valid.label);
        usedIds.add(valid.id);
        high[valid.channel] = Math.max(high[valid.channel], valid.ordinal);
      }
    }
    for (const c of sorted) {
      if (remembered.has(c.conceptId)) continue;
      let channel: ExplorationChannel = "A";
      let ordinal: number;
      if (depth === 0 && !occupied.has("A1")) ordinal = 1;
      else if (depth === 0 && !occupied.has("B1")) { channel = "B"; ordinal = 1; }
      else ordinal = high.A + 1;
      while (occupied.has(`${channel}${ordinal}`)) ordinal++;
      const identity: ConstituentIdentity = {
        id: `derived:${encodeURIComponent(record.id)}:${encodeURIComponent(c.conceptId)}`,
        channel, ordinal, label: `${channel}${ordinal}`, provenance: { known: false },
      };
      remembered.set(c.conceptId, identity);
      occupied.add(identity.label);
      usedIds.add(identity.id);
      high[channel] = Math.max(high[channel], ordinal);
    }
  }
  return new Map(version.constituents.map((c) => [c.conceptId, cloneIdentity(remembered.get(c.conceptId)!)]));
}

/** Called only at introduction, with the actual selected target and current bank snapshots. */
export function captureConstituentProvenance(
  concept: Concept | undefined,
  target: SideTargetConfig | undefined,
  banks: readonly ImportedConceptBankRecord[] = []
): ConstituentIdentity["provenance"] {
  if (!concept) return { known: false };
  if (target?.branchTargetKey) {
    const sep = target.branchTargetKey.indexOf("::");
    const bankId = target.branchTargetKey.slice(0, sep);
    const branchKey = target.branchTargetKey.slice(sep + 2);
    const bank = sep >= 0 ? banks.find((b) => b.id === bankId && b.status === "active") : undefined;
    const branchIds = bank?.branchConceptIdsByNodeKey[branchKey] ?? (branchKey === "__all__" ? bank?.branchConceptIdsByNodeKey.__bank_root__ : undefined);
    if (!bank || !branchIds?.includes(concept.id)) return { known: false };
    const node = bank.nodes.find((n) => n.nodeKey === branchKey);
    return {
      known: true, bankId: bank.id, bankName: bank.bankName, bankVersion: bank.versionLabel,
      branchKey: target.branchTargetKey,
      branchLabel: node?.pathLabels.join(" › ") || (branchKey === "__all__" ? `${bank.bankName} (All Branches)` : node?.name || target.branchLabel || undefined),
    };
  }
  if (!concept.bankId) return { known: false };
  // No selected imported branch: use the concept record's actual origin, not a bank
  // which happens to reuse this canonical concept today.
  const originBank = banks.find((b) => b.id === concept.bankId || (b.bankSlug === concept.bankId && b.versionLabel === concept.bankVersion));
  const originNode = originBank?.nodes.find((node) => node.canonicalConceptId === concept.id);
  return {
    known: true, bankId: originBank?.id ?? concept.bankId, bankVersion: originBank?.versionLabel ?? concept.bankVersion,
    bankName: originBank?.bankName ?? (concept.bankId === SEED_BANK_INFO.bankId ? SEED_BANK_INFO.bankName : undefined),
    ...(originNode ? { branchKey: `${originBank!.id}::${originNode.nodeKey}`, branchLabel: originNode.pathLabels.join(" › ") || originNode.name } : {}),
  };
}

/** Add snapshots to a NEW version only. Retained memberships are deep-cloned unchanged. */
export function withConstituentIdentities(
  version: AmalgamationVersion,
  options: {
    retained?: ReadonlyMap<string, ConstituentIdentity>;
    assignments?: ReadonlyMap<string, IdentityAssignment>;
    catalog?: ReadonlyMap<string, Concept>;
    targets?: { A: SideTargetConfig; B: SideTargetConfig };
    banks?: readonly ImportedConceptBankRecord[];
  } = {}
): AmalgamationVersion {
  const identities = new Map<string, ConstituentIdentity>();
  const occupied = new Set<string>();
  const high = { A: 0, B: 0 };
  for (const c of version.constituents) {
    const retained = options.retained?.get(c.conceptId);
    if (retained) {
      const identity = cloneIdentity(retained);
      identities.set(c.conceptId, identity);
      occupied.add(identity.label);
      high[identity.channel] = Math.max(high[identity.channel], identity.ordinal);
    }
  }
  for (const [index, c] of version.constituents.entries()) {
    if (identities.has(c.conceptId)) continue;
    const assignment = options.assignments?.get(c.conceptId);
    let channel: ExplorationChannel = assignment?.channel ?? (index === 1 ? "B" : "A");
    let ordinal = assignment?.ordinal ?? (index < 2 && !occupied.has(`${channel}1`) ? 1 : high[channel] + 1);
    while (occupied.has(`${channel}${ordinal}`)) ordinal++;
    const identity: ConstituentIdentity = {
      id: `membership:${encodeURIComponent(version.id)}:${encodeURIComponent(c.conceptId)}`,
      label: `${channel}${ordinal}`, channel, ordinal,
      provenance: captureConstituentProvenance(options.catalog?.get(c.conceptId), options.targets?.[channel], options.banks),
    };
    identities.set(c.conceptId, identity);
    occupied.add(identity.label);
    high[channel] = Math.max(high[channel], ordinal);
  }
  return { ...version, constituents: version.constituents.map((c) => ({ ...c, identity: cloneIdentity(identities.get(c.conceptId)!) })) };
}

export function provenanceText(identity: ConstituentIdentity): string {
  const p = identity.provenance;
  if (!p.known) return "Source provenance unavailable (historical or unrecorded).";
  return [p.bankName || p.bankId, p.bankVersion ? `version ${p.bankVersion}` : undefined, p.branchLabel || p.branchKey].filter(Boolean).join(" · ");
}

export function foundationalConceptId(identities: ReadonlyMap<string, ConstituentIdentity>, channel: ExplorationChannel): string | undefined {
  // A1/B1 whenever present; after replacement use the earliest surviving membership.
  return [...identities].filter(([, identity]) => identity.channel === channel)
    .sort((a, b) => a[1].ordinal - b[1].ordinal || a[0].localeCompare(b[0]))[0]?.[0];
}
