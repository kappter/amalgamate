import React, { createContext, useContext, useEffect, useState } from "react";

const MOTION_STORAGE_KEY = "amalgamator.reduced_motion.v1";

interface MotionContextValue {
  reducedMotion: boolean;
  setReducedMotion: (value: boolean) => void;
  toggleReducedMotion: () => void;
}

const MotionContext = createContext<MotionContextValue | null>(null);

function detectInitialReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const saved = window.localStorage.getItem(MOTION_STORAGE_KEY);
    if (saved === "true") return true;
    if (saved === "false") return false;
  } catch {
    /* ignore storage issues */
  }
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [reducedMotion, setReducedMotionState] = useState<boolean>(
    detectInitialReducedMotion
  );

  useEffect(() => {
    const root = document.documentElement;
    if (reducedMotion) {
      root.classList.add("reduced-motion");
    } else {
      root.classList.remove("reduced-motion");
    }
    try {
      window.localStorage.setItem(MOTION_STORAGE_KEY, String(reducedMotion));
    } catch {
      /* ignore */
    }
  }, [reducedMotion]);

  const setReducedMotion = (value: boolean) => setReducedMotionState(value);
  const toggleReducedMotion = () => setReducedMotionState((prev) => !prev);

  return (
    <MotionContext.Provider
      value={{ reducedMotion, setReducedMotion, toggleReducedMotion }}
    >
      {children}
    </MotionContext.Provider>
  );
}

export function useMotion() {
  const ctx = useContext(MotionContext);
  if (!ctx) {
    throw new Error("useMotion must be used within MotionProvider");
  }
  return ctx;
}
