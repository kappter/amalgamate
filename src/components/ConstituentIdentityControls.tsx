import React, { useRef } from "react";
import { Lock, Orbit, Unlock } from "lucide-react";
import { channelColorVariation, provenanceText, type ConstituentIdentity } from "@/modules/identity";
import { cn } from "@/lib/utils";

export interface ConstituentPresentation {
  label: string;
  channel?: "A" | "B";
  accent: string;
  provenance: string;
}

/** Neutral demo labels never claim recovered channel membership or provenance. */
export function useConstituentPresentations(
  conceptIds: readonly string[],
  identities: ReadonlyMap<string, ConstituentIdentity>,
  palette: { A: string; B: string },
  neutral = false,
): Map<string, ConstituentPresentation> {
  const neutralLabels = useRef(new Map<string, string>());
  for (const id of [...conceptIds].sort()) {
    if (!neutralLabels.current.has(id)) {
      neutralLabels.current.set(id, `C${neutralLabels.current.size + 1}`);
    }
  }
  return new Map(conceptIds.map((id) => {
    const identity = neutral ? undefined : identities.get(id);
    return [id, identity ? {
      label: identity.label,
      channel: identity.channel,
      accent: channelColorVariation(palette[identity.channel], identity.ordinal),
      provenance: provenanceText(identity),
    } : {
      label: neutralLabels.current.get(id)!,
      accent: "#94a3b8",
      provenance: "Original source provenance unavailable",
    }];
  }));
}

export function ConstituentIdentityChip({
  identity, locked = false, className,
}: {
  identity: ConstituentPresentation;
  locked?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn("constituent-identity-chip", className)}
      style={{ "--channel-accent": identity.accent } as React.CSSProperties}
      title={`${identity.label}${identity.channel ? ` · Channel ${identity.channel}` : " · Illustration identifier"}${locked ? " · Locked" : ""}`}
    >
      {locked ? <Lock aria-hidden="true" className="h-3 w-3 shrink-0" /> : <Orbit aria-hidden="true" className="h-3 w-3 shrink-0" />}
      <span>{identity.label}</span>
    </span>
  );
}

export function ConstituentLockButton({
  conceptId, name, identity, locked, onToggle, testId, className, style,
}: {
  conceptId: string;
  name: string;
  identity: ConstituentPresentation;
  locked: boolean;
  onToggle: (conceptId: string) => void;
  testId?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const label = `${locked ? "Unlock" : "Lock"} ${identity.label}: ${name}`;
  return (
    <button
      type="button"
      onClick={() => onToggle(conceptId)}
      aria-label={label}
      aria-pressed={locked}
      title={label}
      data-testid={testId}
      data-no-swipe="true"
      className={cn("constituent-lock-button", className)}
      style={{ "--channel-accent": identity.accent, ...style } as React.CSSProperties}
    >
      {locked ? <Lock aria-hidden="true" className="h-4 w-4" /> : <Unlock aria-hidden="true" className="h-4 w-4" />}
    </button>
  );
}
