import React from "react";
import { BookMarked, Clock, Plus, Sparkles } from "lucide-react";
import type { AmalgamationVersion, ConceptionNote } from "@/modules/types";
import { cn } from "@/lib/utils";

interface ConceptionNotesPanelProps {
  version: AmalgamationVersion;
  notes: readonly ConceptionNote[];
  draft: string;
  onDraftChange: (value: string) => void;
  onSaveNote: (content: string) => void;
}

function formatFullTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/**
 * Moment of Conception — immutable, timestamped research & intuition notes (D08).
 * Kept separate from formal evaluations so researchers, teachers, and students
 * can preserve an initial hunch without overwriting earlier thoughts.
 */
export function ConceptionNotesPanel({
  version,
  notes,
  draft,
  onDraftChange,
  onSaveNote,
}: ConceptionNotesPanelProps) {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSaveNote(trimmed);
    onDraftChange("");
  };

  return (
    <section
      aria-label="Moment of Conception notes"
      className="celestial-panel rounded-2xl p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookMarked className="h-4 w-4 text-sky-300" />
          <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Moment of Conception · {version.label}
          </h2>
        </div>
        <span className="font-mono-meta text-[11px] text-slate-400">
          {notes.length} {notes.length === 1 ? "note" : "notes"}
        </span>
      </div>

      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
        Capture an early intuition, analogy, research question, or longer
        reflection separate from formal evaluation. Each entry receives a
        persistent local timestamp and is never silently overwritten.
      </p>

      <form onSubmit={handleSubmit} className="mt-3 space-y-2.5">
        <label htmlFor={`conception-note-${version.id}`} className="sr-only">
          Add timestamped conception or research note
        </label>
        <textarea
          id={`conception-note-${version.id}`}
          rows={3}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder={
            notes.length === 0
              ? "Record the first sense that something might be here—a question, metaphor, or boundary condition..."
              : "Append a follow-up observation or research lead without erasing earlier notes..."
          }
          className="w-full rounded-xl border border-slate-400/20 bg-slate-950/75 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Device-local timestamp · Private to this browser
          </span>
          <button
            type="submit"
            disabled={!draft.trim()}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              draft.trim()
                ? "border border-sky-400/45 bg-sky-400/18 text-sky-100 hover:bg-sky-400/28"
                : "cursor-not-allowed border border-slate-700/60 bg-slate-900 text-slate-500"
            )}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>
              {notes.length === 0
                ? "Timestamp initial note"
                : "Append note"}
            </span>
          </button>
        </div>
      </form>

      {notes.length > 0 && (
        <ol className="mt-4 space-y-2.5 border-t border-slate-400/12 pt-3.5">
          {[...notes].reverse().map((note) => (
            <li
              key={note.id}
              className="rounded-xl border border-slate-400/14 bg-slate-950/65 p-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {note.isInitialObservation ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-400/12 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                      <Sparkles className="h-2.5 w-2.5" />
                      Initial observation
                    </span>
                  ) : (
                    <span className="font-mono-meta text-[10px] text-slate-400">
                      Follow-up note
                    </span>
                  )}
                </div>
                <time className="font-mono-meta inline-flex items-center gap-1 text-[10px] text-slate-400">
                  <Clock className="h-2.5 w-2.5 text-slate-500" />
                  {formatFullTimestamp(note.createdAt)}
                </time>
              </div>
              <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-200">
                {note.content}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
