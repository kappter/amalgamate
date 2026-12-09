import React from "react";
import { Keyboard } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: "[ / ←", description: "Toggle Investigation drawer (Investigation, Notes & Lineage)" },
  { key: "] / →", description: "Toggle Evaluation drawer (Independent Evaluation)" },
  { key: "Esc", description: "Dismiss open drawer or dialog" },
  { key: "N", description: "Explore: next encounter respecting active targets & locks (Compass Center)" },
  { key: "D", description: "Drift: ignore source filters across the full bank; preserve individual locks" },
  { key: "Alt + ↑ / ↓", description: "Broaden / Deepen conceptual hierarchy scope (Compass Up/Down)" },
  { key: "Alt + ← / →", description: "Replace an unlocked Channel A / Channel B constituent" },
  { key: "Shift + L / R", description: "Lock or unlock foundational A1 / B1; other locks are in Stage Help" },
  { key: "P", description: "Select Potential & open lightweight confirmation (Swipe-Up equivalent)" },
  { key: "L", description: "Toggle between The Dance (immersive) and Split layout" },
  { key: "I", description: "Open deliberate Channel A concept selection (the + adds randomly)" },
  { key: "1", description: "Switch to Encounter Observatory" },
  { key: "2", description: "Switch to History & Lineage" },
  { key: "3", description: "Switch to Intellectual Passport & Badges" },
  { key: "4", description: "Switch to Concept Bank Explorer" },
  { key: "5", description: "Switch to Guided Sailboat Demonstration" },
  { key: "?", description: "Toggle this keyboard shortcuts reference" },
];

export function KeyboardShortcutsModal({
  open,
  onClose,
}: KeyboardShortcutsModalProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="celestial-panel max-w-md border-slate-400/25 bg-[#0d1527] text-slate-100">
        <DialogHeader className="border-b border-slate-400/15 pb-3 text-left">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-amber-300" />
            <DialogTitle className="font-display text-lg font-medium text-slate-50">
              Keyboard Navigation
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-slate-400">
            Shortcuts pause automatically while typing in inputs or when a
            dialog is open.
          </DialogDescription>
        </DialogHeader>

        <ul className="mt-1 max-h-[65vh] space-y-2 overflow-y-auto pr-1">
          {SHORTCUTS.map((item) => (
            <li
              key={item.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-400/10 bg-slate-950/60 px-3 py-2 text-xs"
            >
              <span className="text-slate-300">{item.description}</span>
              <kbd className="font-mono-meta shrink-0 rounded border border-amber-300/35 bg-amber-300/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                {item.key}
              </kbd>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
