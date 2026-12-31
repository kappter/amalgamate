import { useEffect, useRef, useState } from "react";
import { useAmalgamator } from "@/contexts/AmalgamatorContext";
import { useAuthUniverse } from "@/contexts/AuthUniverseContext";
import { validateAndPreviewSeedCsv } from "@/modules/seed-engine";
import { makeStudyCsv, parseStudyHandoff, STUDY_KEY, studyBankSlug, type StudyHandoff } from "@/modules/study/handoff";

/** User deliberately opened the local handoff in KappStudy. Never import in a shared universe. */
export function StudyCollectionHandoff() {
  const { activeSpace, activeUniverse, authLoading, selectSpace } = useAuthUniverse();
  const { allConcepts, branchTargetOptions, canImportConceptBanks, commitSeedBankImport, targetOrbWithBranch } = useAmalgamator();
  const [data, setData] = useState<StudyHandoff | null>(null);
  const [visible, setVisible] = useState(false);
  const [status, setStatus] = useState<"pending" | "loading" | "target" | "done" | "error">("pending");
  const [message, setMessage] = useState("");
  const [slug, setSlug] = useState("");
  const consumed = useRef(false);
  const started = useRef(false);
  const local = activeSpace === "local" && !activeUniverse && !authLoading;
  const localRef = useRef(local);
  localRef.current = local;
  const readyContext = useRef({allConcepts, branchTargetOptions, canImportConceptBanks, commitSeedBankImport});
  readyContext.current = {allConcepts, branchTargetOptions, canImportConceptBanks, commitSeedBankImport};

  useEffect(() => {
    if (consumed.current || new URLSearchParams(window.location.search).get("study") !== "1") return;
    consumed.current = true;
    setVisible(true);
    try {
      const raw = sessionStorage.getItem(STUDY_KEY);
      sessionStorage.removeItem(STUDY_KEY);
      const url = new URL(window.location.href);
      url.searchParams.delete("study");
      window.history.replaceState(window.history.state, "", url);
      if (!raw) throw new Error("No study collection arrived. Reopen it from KappStudy.");
      setData(parseStudyHandoff(raw));
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Could not read the collection.");
    }
  }, []);

  useEffect(() => {
    if (!data || !local || !canImportConceptBanks || status !== "pending" || started.current) return;
    started.current = true;
    setStatus("loading");
    void (async () => {
      try {
        const csvText = makeStudyCsv(data);
        const bankSlug = await studyBankSlug(csvText);
        if (!localRef.current) throw new Error("The personal local universe changed. Switch back and retry.");
        const current = readyContext.current;
        if (!current.canImportConceptBanks) throw new Error("Local import is not ready.");
        const existing = current.branchTargetOptions.find(o => o.bankSlug === bankSlug && o.branchNodeKey === "__all__");
        if (!existing) {
          const preview = validateAndPreviewSeedCsv(csvText, {existingConcepts: current.allConcepts, isAuthorized: true});
          if (!preview.valid) throw new Error(preview.errors[0]?.message || "Invalid study collection.");
          await current.commitSeedBankImport({
            bankName: data.label, bankSlug, bankDescription: "Study collection from KappStudy",
            sourceFilename: "kappstudy-collection.csv", sourceAttribution: "KappStudy collection",
            csvText, preview,
          });
        }
        setSlug(bankSlug);
        setStatus("target");
      } catch (err) {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Could not import the study collection.");
      }
    })();
  }, [data, local, canImportConceptBanks, status]);

  useEffect(() => {
    if (!local || status !== "target") return;
    const option = branchTargetOptions.find(o => o.bankSlug === slug && o.branchNodeKey === "__all__");
    if (!option) return;
    targetOrbWithBranch("both", option.targetKey, option.branchName);
    setStatus("done");
  }, [local, status, slug, branchTargetOptions, targetOrbWithBranch]);

  if (!visible) return null;
  return (
    <section role="status" className="mb-4 rounded-xl border border-sky-400/30 bg-slate-900 px-4 py-4 text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{data ? data.label : "KappStudy handoff"}</h2>
          <p className="mt-1 text-sm text-slate-300">
            {status === "error" ? message : status === "done" ? `${data?.rows.length} terms loaded. Both orbs are targeted; press Explore to begin.` :
              authLoading ? "Checking your active universe…" : !local ? "This collection will only be imported into your personal local universe." :
              status === "loading" || status === "target" ? "Preparing the concept bank and both orbs…" : "Preparing your local collection…"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {!authLoading && !local && status !== "done" && status !== "error" && <button type="button" className="rounded-lg bg-sky-600 px-3 py-2 font-semibold text-white" onClick={() => selectSpace("local")}>Switch to personal local universe</button>}
          {status === "error" && data && <button type="button" className="rounded-lg border border-slate-600 px-3 py-2" onClick={() => {started.current = false; setMessage(""); setStatus("pending");}}>Retry</button>}
          <a className="rounded-lg border border-slate-600 px-3 py-2" href="/KappType/learn/">Study workspace</a>
          <button type="button" className="rounded-lg border border-slate-600 px-3 py-2" disabled={status === "loading" || status === "target"} onClick={() => {setVisible(false);setData(null);}}>Dismiss</button>
        </div>
      </div>
    </section>
  );
}
