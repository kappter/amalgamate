import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CURATED_CONCEPT_BANKS } from "../seed-engine/curatedBanks";
import { validateAndPreviewSeedCsv } from "../seed-engine";

describe("Curated concept-set catalog", () => {
  it("has unique IDs and asset filenames", () => {
    expect(new Set(CURATED_CONCEPT_BANKS.map((b) => b.id)).size).toBe(CURATED_CONCEPT_BANKS.length);
    expect(new Set(CURATED_CONCEPT_BANKS.map((b) => b.filename)).size).toBe(CURATED_CONCEPT_BANKS.length);
  });

  for (const bank of CURATED_CONCEPT_BANKS) {
    it(`publishes a complete, valid hierarchy and attribution for ${bank.name}`, () => {
      const root = path.resolve(process.cwd(), "public", "templates");
      const csv = fs.readFileSync(path.join(root, bank.filename), "utf8");
      const preview = validateAndPreviewSeedCsv(csv, { existingConcepts: [], isAuthorized: true });
      expect(preview.errors).toEqual([]);
      expect(preview.valid).toBe(true);
      expect(preview.stats.rootCount).toBe(1);
      expect(preview.stats.conceptCount).toBe(bank.concepts);
      expect(preview.stats.categoryCount).toBe(bank.categories);
      expect(fs.existsSync(path.join(root, bank.provenanceFile))).toBe(true);
      expect(bank.attribution.trim()).not.toBe("");
      expect(bank.rights.trim()).not.toBe("");
    });
  }
});
