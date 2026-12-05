export type AcousticCue = "silent" | "recognition" | "convergence" | "birth";

export interface AcousticCueDescriptor {
  cue: Exclude<AcousticCue, "silent">;
  label: string;
  description: string;
  visualBadgeText: string;
  accentClass: string;
}

export const ACOUSTIC_CUE_DESCRIPTORS: Record<
  Exclude<AcousticCue, "silent">,
  AcousticCueDescriptor
> = {
  recognition: {
    cue: "recognition",
    label: "Recognition",
    description: "A delicate single bell tone when an independent mind recognizes potential.",
    visualBadgeText: "Independent Recognition",
    accentClass: "border-amber-300/45 bg-amber-300/12 text-amber-100",
  },
  convergence: {
    cue: "convergence",
    label: "Convergence",
    description: "A brief harmonic fifth resolution when distinct participants independently converge.",
    visualBadgeText: "Independent Convergence",
    accentClass: "border-sky-400/45 bg-sky-400/14 text-sky-100",
  },
  birth: {
    cue: "birth",
    label: "Conceptual Birth",
    description: "A richer resonant major-ninth chord marking a newly admitted universe concept.",
    visualBadgeText: "Conceptual Birth",
    accentClass: "border-emerald-400/50 bg-emerald-400/14 text-emerald-100",
  },
};

export const AUDIO_PREF_STORAGE_KEY = "amalgamator.audioEnabled.v1";

/**
 * Audio is strictly optional and defaults OFF to protect the contemplative quietness
 * of the observatory and respect browser autoplay policies.
 */
export function loadAudioEnabledPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AUDIO_PREF_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveAudioEnabledPreference(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      AUDIO_PREF_STORAGE_KEY,
      enabled ? "true" : "false"
    );
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

/**
 * Call inside a direct user click/key gesture when the participant opts in to audio
 * so the browser unlocks Web Audio cleanly.
 */
export async function unlockObservatoryAudio(): Promise<boolean> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx.state === "running";
  } catch {
    return false;
  }
}

function scheduleTone(
  ctx: AudioContext,
  options: {
    freq: number;
    startOffsetSec: number;
    durationSec: number;
    peakGain: number;
    type?: OscillatorType;
  }
): void {
  const now = ctx.currentTime + options.startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = options.type ?? "sine";
  osc.frequency.setValueAtTime(options.freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(
    Math.max(0.0002, options.peakGain),
    now + 0.03
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, now + options.durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + options.durationSec + 0.04);
}

/**
 * Synthesizes one of Amalgamator's three original contemplative acoustic signatures
 * using pure Web Audio API oscillators (zero external audio files or recordings).
 * Returns true if audio was scheduled, false if silent/disabled/blocked by browser.
 */
export async function playAcousticSignature(
  cue: AcousticCue,
  options?: { forcePreview?: boolean; enabled?: boolean }
): Promise<boolean> {
  if (cue === "silent") return false;
  const isEnabled = options?.forcePreview
    ? true
    : (options?.enabled ?? loadAudioEnabledPreference());
  if (!isEnabled) return false;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === "suspended") {
      if (options?.forcePreview) {
        await ctx.resume();
      } else {
        // Respect browser autoplay restrictions when not triggered by direct gesture
        return false;
      }
    }
    if (ctx.state !== "running") return false;

    if (cue === "recognition") {
      // Delicate single bell tone (A4 + soft octave harmonic)
      scheduleTone(ctx, {
        freq: 440,
        startOffsetSec: 0,
        durationSec: 0.48,
        peakGain: 0.06,
        type: "sine",
      });
      scheduleTone(ctx, {
        freq: 880,
        startOffsetSec: 0.01,
        durationSec: 0.34,
        peakGain: 0.018,
        type: "triangle",
      });
      return true;
    }

    if (cue === "convergence") {
      // Brief harmonic fifth resolution (D4 -> A4 with gentle overlap)
      scheduleTone(ctx, {
        freq: 293.66,
        startOffsetSec: 0,
        durationSec: 0.52,
        peakGain: 0.055,
        type: "sine",
      });
      scheduleTone(ctx, {
        freq: 440,
        startOffsetSec: 0.14,
        durationSec: 0.68,
        peakGain: 0.06,
        type: "sine",
      });
      scheduleTone(ctx, {
        freq: 587.33,
        startOffsetSec: 0.18,
        durationSec: 0.56,
        peakGain: 0.02,
        type: "triangle",
      });
      return true;
    }

    // Birth: rich, serene resonant major-ninth chord (C4 + G4 + D5 + E5)
    const chord = [
      { freq: 261.63, offset: 0, dur: 1.45, gain: 0.055, type: "sine" as const },
      { freq: 392.0, offset: 0.06, dur: 1.38, gain: 0.048, type: "sine" as const },
      { freq: 587.33, offset: 0.13, dur: 1.25, gain: 0.036, type: "triangle" as const },
      { freq: 659.25, offset: 0.2, dur: 1.2, gain: 0.032, type: "sine" as const },
    ];
    for (const note of chord) {
      scheduleTone(ctx, {
        freq: note.freq,
        startOffsetSec: note.offset,
        durationSec: note.dur,
        peakGain: note.gain,
        type: note.type,
      });
    }
    return true;
  } catch {
    return false;
  }
}

export function getVisualCueForSound(
  cue: AcousticCue
): AcousticCueDescriptor | null {
  if (cue === "silent") return null;
  return ACOUSTIC_CUE_DESCRIPTORS[cue];
}
