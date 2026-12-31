/** The study suite uses a short-lived same-tab handoff; no URL or remote data. */
export const STUDY_KEY = "kappstudy.amalgamate.v1";

export interface StudyHandoff {
  label: string;
  rows: { term: string; definition: string; hint: string }[];
}

export function parseStudyHandoff(raw: string, now = Date.now()): StudyHandoff {
  if (new TextEncoder().encode(raw).length > 2 * 1024 * 1024) throw new Error("Study collection is too large.");
  const value = JSON.parse(raw);
  if (!value || value.version !== 1 || !Number.isFinite(value.createdAt) ||
      now - value.createdAt > 300000 || value.createdAt > now + 30000) {
    throw new Error("The study handoff expired. Reopen your collection in KappStudy.");
  }
  const text = (input: unknown, max: number) => {
    if (typeof input !== "string" || input.trim().length > max) throw new Error("Invalid study text.");
    return input.trim();
  };
  const label = text(value.label, 180);
  if (!label || !Array.isArray(value.rows) || value.rows.length < 2 || value.rows.length > 2000) throw new Error("Choose a collection with 2–2,000 terms.");
  const seen = new Set<string>();
  const rows: StudyHandoff["rows"] = [];
  for (const row of value.rows) {
    if (!row || typeof row !== "object") throw new Error("Invalid study entry.");
    const term = text(row.term, 180);
    const definition = text(row.definition, 2000);
    const hint = text(row.hint, 2000);
    if (!term) throw new Error("Missing study term.");
    const key = term.toLowerCase().replace(/\s+/g, " ");
    if (!seen.has(key)) { seen.add(key); rows.push({term, definition, hint}); }
  }
  if (rows.length < 2) throw new Error("Choose at least two distinct concepts.");
  return {label, rows};
}

export function makeStudyCsv(data: StudyHandoff): string {
  const cell = (v: string) => '"' + v.replace(/"/g, '""') + '"';
  return [
    "node_id,parent_id,name,type,definition",
    ["root", "", data.label, "category", ""].map(cell).join(","),
    ...data.rows.map((row, i) => [`term_${i + 1}`, "root", row.term, "concept", row.definition || row.hint].map(cell).join(",")),
  ].join("\r\n");
}

export async function studyBankSlug(csv: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(csv));
  return "study-" + Array.from(new Uint8Array(hash)).slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}
