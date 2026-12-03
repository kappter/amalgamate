import type { Concept, ConstituentRole } from "../types";

export const SAILBOAT_DEMO_DISCLAIMER =
  "Conceptual illustration only — not a historical reconstruction of the invention of sailing.";

export const SAILBOAT_CONCEPTS: Record<
  "sail" | "boat" | "wind" | "mast" | "rope" | "steering",
  Concept
> = {
  sail: {
    id: "concept_demo_sail",
    name: "Sail",
    definition:
      "A broad expanse of flexible fabric or airfoil material capable of intercepting and redirecting moving air currents.",
    discipline: "engineering",
    subtopic: "Aerodynamic Surfaces",
    difficulty: "foundational",
    source: "demo",
    bankId: "demo_sailboat_illustration",
    bankVersion: "1.0.0",
    version: 1,
  },
  boat: {
    id: "concept_demo_boat",
    name: "Boat",
    definition:
      "A buoyant hollow vessel shaped to displace water, carry payload, and move across a liquid surface with stability.",
    discipline: "engineering",
    subtopic: "Marine Vessels",
    difficulty: "foundational",
    source: "demo",
    bankId: "demo_sailboat_illustration",
    bankVersion: "1.0.0",
    version: 1,
  },
  wind: {
    id: "concept_demo_wind",
    name: "Wind",
    definition:
      "Large-scale movement of air driven by atmospheric pressure differences, carrying continuous directional kinetic energy.",
    discipline: "physics-astronomy",
    subtopic: "Atmospheric Dynamics",
    difficulty: "foundational",
    source: "demo",
    bankId: "demo_sailboat_illustration",
    bankVersion: "1.0.0",
    version: 1,
  },
  mast: {
    id: "concept_demo_mast",
    name: "Mast",
    definition:
      "A vertical structural spar anchored to a hull that elevates and braces a sail against lateral aerodynamic loads.",
    discipline: "engineering",
    subtopic: "Structural Support",
    difficulty: "foundational",
    source: "demo",
    bankId: "demo_sailboat_illustration",
    bankVersion: "1.0.0",
    version: 1,
  },
  rope: {
    id: "concept_demo_rope",
    name: "Rigging & Rope",
    definition:
      "Tensioned lines that connect the sail, mast, and hull so force can be transmitted and sail angle adjusted.",
    discipline: "engineering",
    subtopic: "Mechanical Connectors",
    difficulty: "foundational",
    source: "demo",
    bankId: "demo_sailboat_illustration",
    bankVersion: "1.0.0",
    version: 1,
  },
  steering: {
    id: "concept_demo_steering",
    name: "Steering (Rudder)",
    definition:
      "A submerged hydrodynamic control surface that redirects water flow to regulate heading and resist unwanted drift.",
    discipline: "engineering",
    subtopic: "Control & Regulation",
    difficulty: "foundational",
    source: "demo",
    bankId: "demo_sailboat_illustration",
    bankVersion: "1.0.0",
    version: 1,
  },
};

export const SAILBOAT_CONCEPT_LIST: readonly Concept[] =
  Object.values(SAILBOAT_CONCEPTS);

export interface SailboatDemoStep {
  stepNumber: number;
  id: "encounter" | "evaluate_v1" | "accrete_wind" | "lineage_extensions";
  title: string;
  subtitle: string;
  narrative: string;
  principleHighlight: string;
  constituents: Array<{
    concept: Concept;
    role: ConstituentRole;
    rationale?: string;
  }>;
  versionLabel: string;
  actionPrompt: string;
}

export const SAILBOAT_DEMO_STEPS: readonly SailboatDemoStep[] = [
  {
    stepNumber: 1,
    id: "encounter",
    title: "The Initial Encounter: Sail + Boat",
    subtitle: "Two bodies enter proximity — investigate before judging",
    narrative:
      "Two distinct concepts drift into shared view: a broad sheet of woven fabric (Sail) and a buoyant hull (Boat). Considered strictly by themselves in still air, a cloth and a floating vessel suggest an intriguing pairing, yet something decisive is missing.",
    principleHighlight:
      "Law I (Conceptual Independence): Sail and Boat remain independent concepts with their own definitions and disciplinary histories.",
    constituents: [
      { concept: SAILBOAT_CONCEPTS.sail, role: "constituent" },
      { concept: SAILBOAT_CONCEPTS.boat, role: "foundation" },
    ],
    versionLabel: "v1 — Initial Pair",
    actionPrompt:
      "Inspect Sail and Boat below, then notice why two concepts alone are only the minimum condition for an encounter.",
  },
  {
    stepNumber: 2,
    id: "evaluate_v1",
    title: "Independent Judgment Without Pressure",
    subtitle: "Uncertainty and partial answers are valid inquiry",
    narrative:
      "Before introducing anything new, an explorer might reasonably evaluate Sail + Boat (v1) as 'Insufficient information' or 'Potentially novel and meaningful' while noting that cloth alone does not propel a hull. The Amalgamator preserves that judgment on v1.",
    principleHighlight:
      "Independent Evaluation: There is never an obligation to force a connection. Recording uncertainty or identifying a missing condition is productive inquiry.",
    constituents: [
      { concept: SAILBOAT_CONCEPTS.sail, role: "constituent" },
      { concept: SAILBOAT_CONCEPTS.boat, role: "foundation" },
    ],
    versionLabel: "v1 — Evaluated (Preserved)",
    actionPrompt:
      "Notice how v1 holds its own record. Now see what happens when you introduce an enabling condition.",
  },
  {
    stepNumber: 3,
    id: "accrete_wind",
    title: "Accretion: Introducing Wind as an Enabler",
    subtitle: "A third concept changes the significance of the entire configuration",
    narrative:
      "Wind is not a physical component bolted onto the hull — it is an external enabling condition from atmospheric physics. Introducing Wind branches the encounter from v1 (Sail + Boat) into v2 (Sail + Boat + Wind). Suddenly, fabric intercepts kinetic energy and transfers thrust to the buoyant vessel.",
    principleHighlight:
      "Laws II, III & IV (Accretion, Lineage & Independent Evaluation): v2 retains v1 as its ancestor, does not overwrite v1, and receives its own independent evaluation rather than inheriting v1's votes.",
    constituents: [
      { concept: SAILBOAT_CONCEPTS.sail, role: "constituent" },
      { concept: SAILBOAT_CONCEPTS.boat, role: "foundation" },
      {
        concept: SAILBOAT_CONCEPTS.wind,
        role: "enabler",
        rationale:
          "Supplies the external kinetic energy that transforms an inert cloth and hull into a wind-propelled vessel.",
      },
    ],
    versionLabel: "v2 — Branched Configuration (+ Wind)",
    actionPrompt:
      "Compare v1 and v2: the enabling condition transformed the relationship while keeping v1's original record completely intact.",
  },
  {
    stepNumber: 4,
    id: "lineage_extensions",
    title: "Further Accretion & Multi-Role Lineage",
    subtitle: "Configurations can grow beyond three concepts",
    narrative:
      "Real working configurations often require more than three concepts. Adding a Mast (Structural support), Rigging & Rope (Connector), and Steering (Regulator) demonstrates why Amalgamator models encounters as a versioned hypergraph rather than simple pairs. Every contributor—whether they proposed the pair, introduced the wind, or solved stability—remains visible in the lineage.",
    principleHighlight:
      "Beyond Milestone 0: In later milestones, a community could review a well-developed configuration for crystallization into an independent concept ('Sailboat') available for future encounters like Sailboat + Hydrofoil.",
    constituents: [
      { concept: SAILBOAT_CONCEPTS.sail, role: "constituent" },
      { concept: SAILBOAT_CONCEPTS.boat, role: "foundation" },
      {
        concept: SAILBOAT_CONCEPTS.wind,
        role: "enabler",
        rationale: "External kinetic energy source.",
      },
      {
        concept: SAILBOAT_CONCEPTS.mast,
        role: "structural_support",
        rationale: "Elevates and braces the sail against wind load.",
      },
      {
        concept: SAILBOAT_CONCEPTS.rope,
        role: "connector",
        rationale: "Transmits tension and lets the sailor trim the sail angle.",
      },
      {
        concept: SAILBOAT_CONCEPTS.steering,
        role: "regulator",
        rationale: "Directs course and counteracts lateral drift.",
      },
    ],
    versionLabel: "v3 — Extended Configuration (+ Structural, Connector & Regulator)",
    actionPrompt:
      "Toggle optional extensions below or launch your own first Random or Focus encounter in the Observatory.",
  },
] as const;
