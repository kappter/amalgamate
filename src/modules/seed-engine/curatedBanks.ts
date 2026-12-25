/**
 * Curated concept-bank sets. The CSV is the source of truth; adding a set
 * requires publishing its CSV, documenting provenance, and registering it here.
 */
export interface CuratedConceptBank {
  id: string;
  name: string;
  filename: string;
  description: string;
  concepts: number;
  categories: number;
  attribution: string;
  rights: string;
  provenanceFile: string;
  accent: string;
}

export const CURATED_CONCEPT_BANKS: readonly CuratedConceptBank[] = [
  {
    id: "mimis-garden",
    name: "Mimi's Garden of Flavor",
    filename: "mimis_garden_combined.csv",
    description: "Culinary ingredients, transformations, sensory characteristics, food chemistry, objectives, and tools.",
    concepts: 1773,
    categories: 318,
    attribution: "Mimi's Garden of Flavor V1, prepared for Kappter with Manus AI (2026-12-06); FoodOn ontology contributors; USDA FoodData Central.",
    rights: "CC BY 4.0 original curation and FoodOn; USDA source data CC0 1.0. See rights and attribution.",
    provenanceFile: "MIMIS_GARDEN_LICENSE.md",
    accent: "border-emerald-400/35 bg-emerald-500/[0.06]",
  },
  {
    id: "roget",
    name: "The Roget Garden (1911)",
    filename: "roget-garden-1911.csv",
    description: "The historical thesaurus organized by meaning: abstract relations, space, matter, intellect, volition, and affections.",
    concepts: 1043,
    categories: 141,
    attribution: "Peter Mark Roget, 1911 Thomas Y. Crowell edition, edited by C. O. Sylvester Mawson; Project Gutenberg #22 and #10681.",
    rights: "1911 historical edition, public domain in the United States.",
    provenanceFile: "ROGET_PROVENANCE.md",
    accent: "border-amber-400/35 bg-amber-500/[0.06]",
  },
  {
    id: "rgb-colors",
    name: "RGB Color Visualizer — Named Color Atlas",
    filename: "Amalgamator_RGB_Named_Color_Atlas.csv",
    description: "1,566 named colors organized by hue and lightness, with RGB, hex, HSL, luminance, and eight color-model concepts.",
    concepts: 1574,
    categories: 80,
    attribution: "Name that Color by Chirag Mehta; Kappter RGB Color Visualizer (ntc.js); derived color values and hierarchy.",
    rights: "Name that Color, CC BY 2.5; derived groupings and converted values. See rights and attribution.",
    provenanceFile: "RGB_COLOR_ATLAS_PROVENANCE.md",
    accent: "border-violet-400/35 bg-violet-500/[0.06]",
  },
];
