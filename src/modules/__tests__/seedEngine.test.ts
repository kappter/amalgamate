import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getAllAvailableConcepts } from "../concept-banks";
import { executeCompassAction, type SideTargetConfig } from "../exploration";
import {
  buildBranchTargetOptions,
  buildLocalBankImportTransaction,
  computeBankBranchCoverageSummaries,
  evaluateBranchBadge,
  generateStarterCsvTemplate,
  parseCsvText,
  resolveBranchConceptIdSet,
  reverseLocalBankImport,
  validateAndPreviewSeedCsv,
  type BranchBadgeConfig,
} from "../seed-engine";

describe("Milestone 1.3: Seed Engine CSV Parser & Structural Validator", () => {
  it("parses UTF-8 BOM, Unicode, quoted fields, escaped quotes, and embedded newlines per RFC 4180", () => {
    const csv =
      "\uFEFFnode_id,parent_id,name,type,definition,source_url,rights,difficulty,source_ref\n" +
      'root,,Épistémologie & 太極,category,"Root branch with ""quotes"", commas,\nand newline",https://example.org/epi,Public Domain,,R-0\n' +
      'c1,root,"Naïve Bayes (確率)",concept,"Probabilistic classifier, ""simple"" yet potent",https://example.org/nb,CC0-1.0,advanced,§1.1\n';

    const parsed = parseCsvText(csv);
    expect(parsed.syntaxErrors).toHaveLength(0);
    expect(parsed.headers).toEqual([
      "node_id",
      "parent_id",
      "name",
      "type",
      "definition",
      "source_url",
      "rights",
      "difficulty",
      "source_ref",
    ]);
    expect(parsed.records).toHaveLength(2);
    expect(parsed.records[0].fields[2]).toBe("Épistémologie & 太極");
    expect(parsed.records[0].fields[4]).toBe(
      'Root branch with "quotes", commas,\nand newline'
    );
    expect(parsed.records[1].fields[2]).toBe("Naïve Bayes (確率)");
  });

  it("validates starter template cleanly with zero errors", () => {
    const csv = generateStarterCsvTemplate();
    const preview = validateAndPreviewSeedCsv(csv, {
      existingConcepts: getAllAvailableConcepts([]),
      isAuthorized: true,
    });
    expect(preview.valid).toBe(true);
    expect(preview.errors).toHaveLength(0);
    expect(preview.roots.length).toBeGreaterThanOrEqual(1);
    expect(preview.stats.conceptCount).toBeGreaterThanOrEqual(2);
  });

  it("rejects missing required columns, invalid types, unsafe URLs, and invalid difficulty values", () => {
    const missingCol = validateAndPreviewSeedCsv("node_id,parent_id,name\nr1,,Root");
    expect(missingCol.valid).toBe(false);
    expect(missingCol.errors.some((e) => e.code === "MISSING_REQUIRED_COLUMN")).toBe(true);

    const badFields = validateAndPreviewSeedCsv(
      "node_id,parent_id,name,type,source_url,difficulty\n" +
        "r1,,Root,folder,javascript:alert(1),impossible\n"
    );
    expect(badFields.valid).toBe(false);
    expect(badFields.errors.some((e) => e.code === "INVALID_TYPE")).toBe(true);
    expect(badFields.errors.some((e) => e.code === "INVALID_SOURCE_URL")).toBe(true);
    expect(badFields.errors.some((e) => e.code === "INVALID_DIFFICULTY")).toBe(
      true
    );
  });

  it("rejects missing parents, duplicate node_ids, self-loops, multi-hop cycles, and unauthorized imports", () => {
    const badGraph = [
      "node_id,parent_id,name,type",
      "root,,Root,category",
      "dup,root,First,concept",
      "dup,root,Second,concept",
      "orphan,ghost_parent,Orphan,concept",
      "self,self,Self Cycle,category",
      "cyc_a,cyc_c,Cycle A,category",
      "cyc_b,cyc_a,Cycle B,category",
      "cyc_c,cyc_b,Cycle C,category",
    ].join("\n");

    const preview = validateAndPreviewSeedCsv(badGraph, {
      isAuthorized: false,
    });

    expect(preview.valid).toBe(false);
    const codes = new Set(preview.errors.map((e) => e.code));
    expect(codes.has("UNAUTHORIZED_IMPORT")).toBe(true);
    expect(codes.has("DUPLICATE_NODE_ID")).toBe(true);
    expect(codes.has("MISSING_PARENT")).toBe(true);
    expect(codes.has("CIRCULAR_REFERENCE")).toBe(true);
  });

  it("supports deep hierarchies and enforces safe operational max depth", () => {
    // 7-level hierarchy (depths 0..6) succeeds
    const validDeepRows = ["node_id,parent_id,name,type"];
    for (let i = 0; i <= 6; i++) {
      validDeepRows.push(
        `n${i},${i === 0 ? "" : `n${i - 1}`},Level ${i},${i === 6 ? "concept" : "category"}`
      );
    }
    const okPreview = validateAndPreviewSeedCsv(validDeepRows.join("\n"));
    expect(okPreview.valid).toBe(true);
    expect(okPreview.stats.maxDepth).toBe(6);

    // 70-level chain exceeds operational limit (64)
    const tooDeepRows = ["node_id,parent_id,name,type"];
    for (let i = 0; i <= 70; i++) {
      tooDeepRows.push(
        `d${i},${i === 0 ? "" : `d${i - 1}`},Depth ${i},${i === 70 ? "concept" : "category"}`
      );
    }
    const failPreview = validateAndPreviewSeedCsv(tooDeepRows.join("\n"));
    expect(failPreview.valid).toBe(false);
    expect(failPreview.errors.some((e) => e.code === "MAX_DEPTH_EXCEEDED")).toBe(
      true
    );
  });
});

describe("Milestone 1.3: Non-Overwriting Canonical Reuse, Versioning, Reversal & Branch Exploration", () => {
  const bankACsv = [
    "node_id,parent_id,name,type,definition,rights,difficulty,source_ref",
    "a_root,,Atlas Alpha,category,Root of Alpha,CC0,,A0",
    "a_phys,a_root,Wave Systems,category,Oscillatory phenomena,CC0,,A1",
    "a_res,a_phys,Resonance,concept,Attempted override definition that MUST NOT overwrite seed bank,CC0,foundational,A1.1",
    "a_sol,a_phys,Soliton Envelope,concept,Self-reinforcing localized wave packet,CC0,advanced,A1.2",
    "a_soc,a_root,Collective Forms,category,Social structures,CC0,,A2",
    "a_poly,a_soc,Polycentric Commons,concept,Multi-center self-governing resource system,CC0,intermediate,A2.1",
    "a_rit,a_soc,Civic Ritual,concept,Repeated symbolic practice aligning shared attention,CC0,foundational,A2.2",
  ].join("\n");

  const bankBCsv = [
    "node_id,parent_id,name,type,definition,rights,difficulty,source_ref",
    "b_root,,Atlas Beta,category,Root of Beta,CC0,,B0",
    "b_acou,b_root,Acoustic Ecology,category,Soundscapes,CC0,,B1",
    "b_res,b_acou,Resonance,concept,Another bank referencing Resonance without duplicating canonical identity,CC0,intermediate,B1.1",
    "b_echo,b_acou,Bioacoustic Echo,concept,Animal vocalization shaped by terrain reflections,CC0,specialized,B1.2",
    "b_hum,b_acou,Infrasonic Hum,concept,Low-frequency environmental oscillation,CC0,graduate,B1.3",
  ].join("\n");

  it("never overwrites existing seed concepts, reuses canonical identity across separate banks, and supports reversible versioning", async () => {
    const seedConcepts = getAllAvailableConcepts([]);
    const originalResonance = seedConcepts.find((c) => c.name === "Resonance");
    expect(originalResonance).toBeDefined();

    // Import Bank A v1
    const previewA = validateAndPreviewSeedCsv(bankACsv, {
      existingConcepts: seedConcepts,
    });
    expect(previewA.valid).toBe(true);
    expect(previewA.stats.existingCanonicalMatches).toBe(1);
    expect(previewA.duplicates).toHaveLength(1);

    const txA1 = await buildLocalBankImportTransaction({
      universeId: "local-test",
      bankName: "Atlas Alpha",
      sourceFilename: "atlas-alpha-v1.csv",
      csvText: bankACsv,
      preview: previewA,
      existingCatalog: seedConcepts,
      priorBanks: [],
    });

    expect(txA1.createdBank.versionNumber).toBe(1);
    expect(txA1.createdBank.reusedCanonicalConceptsCount).toBe(1);
    // Resonance was NOT added as a duplicate concept
    expect(
      txA1.newCanonicalConcepts.some((c) => c.name === "Resonance")
    ).toBe(false);
    const catalogAfterA1 = [...seedConcepts, ...txA1.newCanonicalConcepts];
    expect(
      catalogAfterA1.find((c) => c.id === originalResonance!.id)?.definition
    ).toBe(originalResonance!.definition);

    // Import Bank B v1 — shares canonical Resonance with Seed Bank & Bank A
    const previewB = validateAndPreviewSeedCsv(bankBCsv, {
      existingConcepts: catalogAfterA1,
    });
    expect(previewB.valid).toBe(true);
    expect(previewB.stats.existingCanonicalMatches).toBe(1);

    const txB1 = await buildLocalBankImportTransaction({
      universeId: "local-test",
      bankName: "Atlas Beta",
      sourceFilename: "atlas-beta-v1.csv",
      csvText: bankBCsv,
      preview: previewB,
      existingCatalog: catalogAfterA1,
      priorBanks: txA1.nextBanks,
    });

    const aResNode = txA1.createdBank.nodes.find((n) => n.nodeKey === "a_res");
    const bResNode = txB1.createdBank.nodes.find((n) => n.nodeKey === "b_res");
    expect(aResNode?.canonicalConceptId).toBe(originalResonance!.id);
    expect(bResNode?.canonicalConceptId).toBe(originalResonance!.id);

    // Import Bank A v2 -> supersedes v1; Reversing v2 restores v1
    const txA2 = await buildLocalBankImportTransaction({
      universeId: "local-test",
      bankName: "Atlas Alpha",
      sourceFilename: "atlas-alpha-v2.csv",
      csvText: bankACsv,
      preview: previewA,
      existingCatalog: [...catalogAfterA1, ...txB1.newCanonicalConcepts],
      priorBanks: txB1.nextBanks,
    });
    expect(txA2.createdBank.versionNumber).toBe(2);
    expect(
      txA2.nextBanks.find((b) => b.id === txA1.createdBank.id)?.status
    ).toBe("superseded");

    const afterReverse = reverseLocalBankImport(
      txA2.nextBanks,
      txA2.createdBank.id,
      "Rollback test"
    );
    expect(
      afterReverse.find((b) => b.id === txA2.createdBank.id)?.status
    ).toBe("reversed");
    expect(
      afterReverse.find((b) => b.id === txA1.createdBank.id)?.status
    ).toBe("active");
  });

  it("supports orb exploration within branches, across branches, and across separate banks, plus versioned branch coverage and branch badges", async () => {
    const seedConcepts = getAllAvailableConcepts([]);
    const previewA = validateAndPreviewSeedCsv(bankACsv, {
      existingConcepts: seedConcepts,
    });
    const txA = await buildLocalBankImportTransaction({
      universeId: "local-test",
      bankName: "Atlas Alpha",
      sourceFilename: "alpha.csv",
      csvText: bankACsv,
      preview: previewA,
      existingCatalog: seedConcepts,
      priorBanks: [],
    });
    const catalogAfterA = [...seedConcepts, ...txA.newCanonicalConcepts];

    const previewB = validateAndPreviewSeedCsv(bankBCsv, {
      existingConcepts: catalogAfterA,
    });
    const txB = await buildLocalBankImportTransaction({
      universeId: "local-test",
      bankName: "Atlas Beta",
      sourceFilename: "beta.csv",
      csvText: bankBCsv,
      preview: previewB,
      existingCatalog: catalogAfterA,
      priorBanks: txA.nextBanks,
    });
    const fullCatalog = [...catalogAfterA, ...txB.newCanonicalConcepts];
    const banks = txB.nextBanks;

    const resolver = (key: string) => resolveBranchConceptIdSet(banks, key);
    const waveKey = `${txA.createdBank.id}::a_phys`;
    const socKey = `${txA.createdBank.id}::a_soc`;
    const acouKey = `${txB.createdBank.id}::b_acou`;

    // 1. Within-branch exploration (both orbs in Wave Systems)
    const withinTarget: SideTargetConfig = {
      discipline: "any",
      level: "any",
      locked: false,
      branchTargetKey: waveKey,
      branchLabel: "Wave Systems",
    };
    const withinRes = executeCompassAction("explore", {
      allConcepts: fullCatalog,
      currentConcepts: [],
      leftTarget: withinTarget,
      rightTarget: withinTarget,
      branchConceptResolver: resolver,
    });
    expect(withinRes.ok).toBe(true);
    if (withinRes.ok) {
      const waveSet = resolver(waveKey)!;
      expect(waveSet.has(withinRes.concepts[0].id)).toBe(true);
      expect(waveSet.has(withinRes.concepts[1].id)).toBe(true);
      expect(withinRes.concepts[0].id).not.toBe(withinRes.concepts[1].id);
    }

    // 2. Cross-branch exploration (Wave Systems x Collective Forms)
    const crossBranchRes = executeCompassAction("explore", {
      allConcepts: fullCatalog,
      currentConcepts: [],
      leftTarget: withinTarget,
      rightTarget: {
        discipline: "any",
        level: "any",
        locked: false,
        branchTargetKey: socKey,
        branchLabel: "Collective Forms",
      },
      branchConceptResolver: resolver,
    });
    expect(crossBranchRes.ok).toBe(true);
    if (crossBranchRes.ok) {
      expect(resolver(waveKey)!.has(crossBranchRes.concepts[0].id)).toBe(true);
      expect(resolver(socKey)!.has(crossBranchRes.concepts[1].id)).toBe(true);
    }

    // 3. Cross-bank exploration (Atlas Alpha: Collective Forms x Atlas Beta: Acoustic Ecology)
    const crossBankRes = executeCompassAction("explore", {
      allConcepts: fullCatalog,
      currentConcepts: [],
      leftTarget: {
        discipline: "any",
        level: "any",
        locked: false,
        branchTargetKey: socKey,
        branchLabel: "Collective Forms",
      },
      rightTarget: {
        discipline: "any",
        level: "any",
        locked: false,
        branchTargetKey: acouKey,
        branchLabel: "Acoustic Ecology",
      },
      branchConceptResolver: resolver,
    });
    expect(crossBankRes.ok).toBe(true);
    if (crossBankRes.ok) {
      expect(resolver(socKey)!.has(crossBankRes.concepts[0].id)).toBe(true);
      expect(resolver(acouKey)!.has(crossBankRes.concepts[1].id)).toBe(true);
    }

    // 4. Versioned branch coverage & configurable branch-specific exploration badges
    const options = buildBranchTargetOptions(banks);
    expect(options.some((o) => o.targetKey === waveKey)).toBe(true);
    expect(options.some((o) => o.targetKey === acouKey)).toBe(true);

    const badgeCfg: BranchBadgeConfig = {
      id: "bb-1",
      universeId: "local-test",
      bankImportId: txA.createdBank.id,
      bankSlug: txA.createdBank.bankSlug,
      branchNodeKey: "a_phys",
      branchName: "Wave Systems",
      badgeSlug: "wave-scout",
      badgeName: "Wave Scout",
      badgeDescription: "Explore both concepts in Wave Systems (exposure, not mastery).",
      minDistinctConcepts: 2,
      minCoverageRatio: 1.0,
      accentHex: "#e5b567",
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    const waveIds = Array.from(resolver(waveKey)!);
    // Expose 1 of 2 -> 50%, badge not yet earned
    const halfSummary = computeBankBranchCoverageSummaries(
      banks,
      new Set([waveIds[0]]),
      [badgeCfg]
    );
    const alphaHalf = halfSummary.find(
      (b) => b.bankImportId === txA.createdBank.id
    )!;
    const waveHalf = alphaHalf.branches.find(
      (br) => br.branchNodeKey === "a_phys"
    )!;
    expect(waveHalf.exposedDistinctConcepts).toBe(1);
    expect(waveHalf.versionedTotalConcepts).toBe(2);
    expect(waveHalf.coverageRatio).toBeCloseTo(0.5);
    expect(waveHalf.badges[0].earned).toBe(false);

    // Expose 2 of 2 -> 100%, badge earned
    const fullBadgeEval = evaluateBranchBadge(badgeCfg, 2, 2);
    expect(fullBadgeEval.earned).toBe(true);
    expect(fullBadgeEval.remainingConcepts).toBe(0);
  });
});

describe("Milestone 1.3: Verified 1911 Public-Domain Roget Garden CSV Integration", () => {
  it("parses, validates, imports, and explores the full 1,184-node templates/roget-garden-1911.csv without hardcoding", async () => {
    const rogetPath = path.resolve(
      process.cwd(),
      "templates/roget-garden-1911.csv"
    );
    const csvText = fs.readFileSync(rogetPath, "utf8");
    const preview = validateAndPreviewSeedCsv(csvText, {
      existingConcepts: getAllAvailableConcepts([]),
      isAuthorized: true,
    });

    expect(preview.valid).toBe(true);
    expect(preview.errors).toHaveLength(0);
    expect(preview.stats.totalRows).toBe(1184);
    expect(preview.stats.categoryCount).toBe(141);
    expect(preview.stats.conceptCount).toBe(1043);
    expect(preview.stats.maxDepth).toBe(6);

    // Verify all 6 historical Roget Classes are present directly under the root
    const classNames = preview.roots[0].children.map((c) => c.row.name);
    expect(classNames).toHaveLength(6);
    expect(classNames[0]).toContain("Class I");
    expect(classNames[5]).toContain("Class VI");

    // Verify full 1..1000 historical Roget numbering preserved in source_ref
    const conceptRefs = new Set(
      preview.rows
        .filter((r) => r.type === "concept")
        .map((r) => r.sourceRef)
    );
    expect(
      Array.from(conceptRefs).some((ref) => ref.includes("#1") || ref.includes("1."))
    ).toBe(true);
    expect(
      Array.from(conceptRefs).some((ref) => ref.includes("1000"))
    ).toBe(true);

    // Import via the exact same universal pipeline and target Class I x Class VI
    const seedConcepts = getAllAvailableConcepts([]);
    const tx = await buildLocalBankImportTransaction({
      universeId: "roget-test",
      bankName: "The Roget Garden (1911)",
      sourceFilename: "roget-garden-1911.csv",
      csvText,
      preview,
      existingCatalog: seedConcepts,
      priorBanks: [],
    });

    const fullCatalog = [...seedConcepts, ...tx.newCanonicalConcepts];
    const resolver = (key: string) =>
      resolveBranchConceptIdSet(tx.nextBanks, key);
    const class1NodeId = preview.roots[0].children[0].row.nodeId;
    const class6NodeId = preview.roots[0].children[5].row.nodeId;
    const class1Key = `${tx.createdBank.id}::${class1NodeId}`;
    const class6Key = `${tx.createdBank.id}::${class6NodeId}`;

    const crossClass = executeCompassAction("explore", {
      allConcepts: fullCatalog,
      currentConcepts: [],
      leftTarget: {
        discipline: "any",
        level: "any",
        locked: false,
        branchTargetKey: class1Key,
        branchLabel: "CLASS I: Abstract Relations",
      },
      rightTarget: {
        discipline: "any",
        level: "any",
        locked: false,
        branchTargetKey: class6Key,
        branchLabel: "CLASS VI: Affections",
      },
      branchConceptResolver: resolver,
    });
    expect(crossClass.ok).toBe(true);
    if (crossClass.ok) {
      expect(resolver(class1Key)!.has(crossClass.concepts[0].id)).toBe(true);
      expect(resolver(class6Key)!.has(crossClass.concepts[1].id)).toBe(true);
    }
  });
});
