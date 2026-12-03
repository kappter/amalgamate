#!/usr/bin/env node
/**
 * Generates idempotent SQL seed script (supabase/seed/seed_bank_v1.sql)
 * directly from src/data/seed-bank-v1.json so the PostgreSQL seed catalog
 * matches the browser seed bank 1:1.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const seedJsonPath = path.join(root, "src/data/seed-bank-v1.json");
const outSqlPath = path.join(root, "supabase/seed/seed_bank_v1.sql");

const seedBank = JSON.parse(fs.readFileSync(seedJsonPath, "utf8"));

const DISCIPLINE_VISUALS = {
  "physics-astronomy": { accentHex: "#60A5FA", glowRgba: "rgba(96, 165, 250, 0.34)" },
  mathematics: { accentHex: "#818CF8", glowRgba: "rgba(129, 140, 248, 0.34)" },
  "computer-science": { accentHex: "#38BDF8", glowRgba: "rgba(56, 189, 248, 0.34)" },
  biology: { accentHex: "#34D399", glowRgba: "rgba(52, 211, 153, 0.34)" },
  engineering: { accentHex: "#F59E0B", glowRgba: "rgba(245, 158, 11, 0.34)" },
  music: { accentHex: "#C084FC", glowRgba: "rgba(192, 132, 252, 0.34)" },
  philosophy: { accentHex: "#E5B567", glowRgba: "rgba(229, 181, 103, 0.36)" },
  language: { accentHex: "#F472B6", glowRgba: "rgba(244, 114, 182, 0.32)" },
  "art-design": { accentHex: "#FB7185", glowRgba: "rgba(251, 113, 133, 0.32)" },
  "human-experience": { accentHex: "#2DD4BF", glowRgba: "rgba(45, 212, 191, 0.34)" },
  custom: { accentHex: "#A78BFA", glowRgba: "rgba(167, 139, 250, 0.36)" },
};

function sqlStr(value) {
  return `'${String(value ?? "").replace(/'/g, "''")}'`;
}

const lines = [];
lines.push("-- ============================================================================");
lines.push(`-- Amalgamator Seed Bank SQL (${seedBank.bankId} v${seedBank.bankVersion})`);
lines.push("-- Auto-generated from src/data/seed-bank-v1.json via scripts/generate-seed-sql.mjs");
lines.push("-- Idempotent: safe to re-run without duplicating disciplines or concepts.");
lines.push("-- ============================================================================");
lines.push("");
lines.push("BEGIN;");
lines.push("");
lines.push("-- 1. Disciplines (10 curated seed disciplines + custom fallback)");

const allDisciplines = [
  ...seedBank.disciplines,
  {
    id: "custom",
    label: "User-Proposed",
    shortLabel: "Custom",
    description: "Concepts introduced by participants during inquiry.",
  },
];

allDisciplines.forEach((d, idx) => {
  const vis = DISCIPLINE_VISUALS[d.id] || DISCIPLINE_VISUALS.custom;
  lines.push(
    `INSERT INTO public.disciplines (id, label, short_label, description, accent_hex, glow_rgba, sort_order) VALUES (${sqlStr(d.id)}, ${sqlStr(d.label)}, ${sqlStr(d.shortLabel)}, ${sqlStr(d.description)}, ${sqlStr(vis.accentHex)}, ${sqlStr(vis.glowRgba)}, ${idx + 1}) ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, short_label = EXCLUDED.short_label, description = EXCLUDED.description, accent_hex = EXCLUDED.accent_hex, glow_rgba = EXCLUDED.glow_rgba, sort_order = EXCLUDED.sort_order;`
  );
});

lines.push("");
lines.push("-- 2. System Concept Bank");
lines.push(
  `INSERT INTO public.concept_banks (bank_key, version, name, description, is_system, universe_id) VALUES (${sqlStr(seedBank.bankId)}, ${sqlStr(seedBank.bankVersion)}, ${sqlStr(seedBank.bankName)}, ${sqlStr(seedBank.description)}, true, NULL) ON CONFLICT DO NOTHING;`
);

lines.push("");
lines.push(`-- 3. Curated Concepts (${seedBank.concepts.length} concepts + version 1 definitions)`);
lines.push("DO $$");
lines.push("DECLARE");
lines.push("  v_bank_id uuid;");
lines.push("  v_concept_id uuid;");
lines.push("BEGIN");
lines.push(
  `  SELECT id INTO v_bank_id FROM public.concept_banks WHERE bank_key = ${sqlStr(seedBank.bankId)} AND version = ${sqlStr(seedBank.bankVersion)} AND is_system = true LIMIT 1;`
);

for (const c of seedBank.concepts) {
  lines.push(
    `  INSERT INTO public.concepts (stable_key, universe_id, concept_bank_id, discipline_id, is_user_proposed) VALUES (${sqlStr(c.id)}, NULL, v_bank_id, ${sqlStr(c.discipline)}, false) ON CONFLICT DO NOTHING;`
  );
  lines.push(
    `  SELECT id INTO v_concept_id FROM public.concepts WHERE stable_key = ${sqlStr(c.id)} AND universe_id IS NULL LIMIT 1;`
  );
  lines.push(
    `  INSERT INTO public.concept_versions (concept_id, version_number, name, subtopic, definition, difficulty) VALUES (v_concept_id, 1, ${sqlStr(c.name)}, ${sqlStr(c.subtopic)}, ${sqlStr(c.definition)}, ${sqlStr(c.difficulty)}) ON CONFLICT (concept_id, version_number) DO NOTHING;`
  );
}

lines.push("END $$;");
lines.push("");
lines.push("COMMIT;");
lines.push("");

fs.mkdirSync(path.dirname(outSqlPath), { recursive: true });
fs.writeFileSync(outSqlPath, lines.join("\n"), "utf8");
console.log(`Generated ${outSqlPath} with ${allDisciplines.length} disciplines and ${seedBank.concepts.length} concepts.`);
