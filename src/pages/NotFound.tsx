import { Orbit } from "lucide-react";
import { Link } from "wouter";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <div className="celestial-panel max-w-md rounded-2xl p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-300/35 bg-amber-300/10">
          <Orbit className="h-6 w-6 text-amber-300" />
        </div>
        <p className="font-mono-meta mt-4 text-xs tracking-wider text-amber-200 uppercase">
          404 · Uncharted Region
        </p>
        <h1 className="font-display mt-2 text-2xl font-medium text-slate-50">
          This path is outside the Observatory
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Return to the primary Amalgamator workspace to continue your
          conceptual encounters.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#e5b567] px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-[#eec57d]"
        >
          <Orbit className="h-4 w-4" />
          Return to Observatory
        </Link>
      </div>
    </div>
  );
}
