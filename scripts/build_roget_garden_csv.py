#!/usr/bin/env python3
"""
Deterministic converter for the 1911 public-domain edition of
Roget's Thesaurus of English Words and Phrases into Amalgamator's
universal hierarchical CSV contract.

Source Edition (Verified Public Domain):
  - Title: Roget's Thesaurus of English Words and Phrases (1911 Edition)
  - Original Author: Peter Mark Roget (1779-1869), first published 1852
  - 1911 Edition Publisher: Thomas Y. Crowell Company, New York (1911),
    edited by C. O. Sylvester Mawson (1870-1938)
  - Public-Domain Digital Text Source:
    Project Gutenberg eBook #10681 (https://www.gutenberg.org/ebooks/10681),
    derived from Project Gutenberg eBook #22 (https://www.gutenberg.org/ebooks/22,
    transcribed by MICRA, Inc. with explicit public-domain dedication).
  - Project Gutenberg header/footer and trademark notices are stripped; this
    output contains only the derived public-domain historical taxonomy and
    concise headword glosses with explicit source attribution.

Universal CSV Contract Columns:
  node_id,parent_id,name,type,definition,source_url,rights,difficulty,source_ref
"""

from __future__ import annotations

import csv
import re
import sys
from pathlib import Path

SOURCE_URL = "https://www.gutenberg.org/ebooks/10681"
RIGHTS_STATEMENT = (
    "Public Domain (1911 Thomas Y. Crowell edition of Peter Mark Roget's "
    "Thesaurus; verified public domain via Project Gutenberg #10681 / #22, "
    "MICRA public-domain transcription)"
)

ROMAN_RE = re.compile(r"^(CLASS|DIVISION|SECTION)\s+([IVX]+)\.?\s*$")
ALLCAPS_SUBSEC_RE = re.compile(r"^(\d+)\.\s+([A-Z0-9,\s;\-\'\"&\(\)\.]+)$")
TITLECASE_SUBDIV_RE = re.compile(r"^(\d+)\.\s+([A-Za-z][^\—]{2,80})$")
ENTRY_START_RE = re.compile(r"^(\d+[a-z]?)\.\s+(.*)$")


def smart_title(text: str) -> str:
    """Convert ALL-CAPS historical headings into readable Title Case."""
    small = {"of", "in", "to", "the", "and", "or", "for", "with", "on", "a", "an", "as", "by"}
    words = re.split(r"\s+", text.strip())
    out = []
    for idx, word in enumerate(words):
        clean = word.lower()
        if idx > 0 and clean in small:
            out.append(clean)
        else:
            out.append(clean.capitalize())
    return " ".join(out)


def clean_gloss(raw_body: str, max_len: int = 240) -> str:
    """Extract a concise, readable 1911 definition/lexicon gloss from an entry body."""
    # Collapse whitespace and remove cross-reference markers like "&c 494", "&c adj.", daggers
    text = re.sub(r"\s+", " ", raw_body).strip()
    # Remove inline editorial cross-ref noise "&c (something) 123", "&c adj.", "&c 494"
    text = re.sub(
        r"&c\.?\s*(?:\([^)]+\)\s*)?(?:\d+[a-z]?\b|\b(?:n|v|adj|adv)\.)*",
        "",
        text,
        flags=re.IGNORECASE,
    )
    text = re.sub(r"\{[^}]+\}", "", text)
    text = text.replace("†", "").replace("|!", "").replace("|", "")
    text = re.sub(r"\s*([,;:.])\s*", r"\1 ", text)
    text = re.sub(r"\.\s+\]", ".]", text)
    text = re.sub(r"\s+([,;:.])", r"\1", text)
    text = re.sub(r"[;,\s]+$", "", text)
    text = re.sub(r"\s{2,}", " ", text).strip()

    if len(text) <= max_len:
        return text

    # Trim gracefully at a semicolon or comma boundary near max_len
    snippet = text[:max_len]
    cut = max(snippet.rfind(";"), snippet.rfind(","), snippet.rfind(" "))
    if cut > int(max_len * 0.55):
        snippet = snippet[:cut]
    return snippet.rstrip(" ,;:") + "…"


def slugify(value: str, max_len: int = 32) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_")
    return s[:max_len] or "node"


def parse_roget_1911(source_path: Path) -> list[dict[str, str]]:
    raw_text = source_path.read_text(encoding="utf-8-sig")
    lines = raw_text.splitlines()

    start_idx = next(
        (i + 1 for i, l in enumerate(lines) if "*** START OF THE PROJECT GUTENBERG" in l),
        0,
    )
    end_idx = next(
        (i for i, l in enumerate(lines) if "*** END OF THE PROJECT GUTENBERG" in l),
        len(lines),
    )
    body_lines = lines[start_idx:end_idx]

    # Locate "CLASS I"
    first_class_idx = next(
        (i for i, l in enumerate(body_lines) if l.strip() == "CLASS I"),
        0,
    )
    body_lines = body_lines[first_class_idx:]

    rows: list[dict[str, str]] = []
    seen_ids: set[str] = set()

    def add_row(row: dict[str, str]) -> None:
        nid = row["node_id"]
        if nid in seen_ids:
            raise ValueError(f"Duplicate node_id generated: {nid}")
        seen_ids.add(nid)
        rows.append(row)

    root_id = "roget_1911_root"
    add_row(
        {
            "node_id": root_id,
            "parent_id": "",
            "name": "The Roget Garden (1911 Thesaurus)",
            "type": "category",
            "definition": (
                "Peter Mark Roget's historical classification of ideas (1911 "
                "public-domain Crowell edition): six primary classes branching "
                "through divisions, sections, and over one thousand numbered "
                "conceptual headings."
            ),
            "source_url": SOURCE_URL,
            "rights": RIGHTS_STATEMENT,
            "difficulty": "",
            "source_ref": "Roget's Thesaurus (1911 Edition) — Root Taxonomy",
        }
    )

    current_class_id: str | None = None
    current_class_label = ""
    current_division_id: str | None = None
    current_division_label = ""
    current_section_id: str | None = None
    current_section_label = ""
    current_subsec_id: str | None = None
    current_subsec_label = ""
    current_subdiv_id: str | None = None
    current_subdiv_label = ""

    # Split into blank-line separated paragraphs so wrapped numbered headings
    # (such as #100, #288, #468, #477, #829, #830) are reconstructed cleanly!
    paragraphs: list[list[str]] = []
    buf: list[str] = []
    for raw in body_lines:
        stripped = raw.strip()
        if stripped == "":
            if buf:
                paragraphs.append(buf)
                buf = []
        elif ROMAN_RE.match(stripped) and buf and not ROMAN_RE.match(buf[-1].strip()):
            # Start a fresh structural block even when no blank line precedes DIVISION/SECTION
            paragraphs.append(buf)
            buf = [raw.rstrip()]
        else:
            buf.append(raw.rstrip())
    if buf:
        paragraphs.append(buf)

    # Track pending entry body across indented continuation paragraphs
    active_entry: dict[str, str] | None = None
    active_body_parts: list[str] = []

    def flush_entry() -> None:
        nonlocal active_entry, active_body_parts
        if active_entry is None:
            return
        body = " ".join(active_body_parts)
        gloss = clean_gloss(body)
        if active_entry["definition"]:
            active_entry["definition"] = f"{active_entry['definition']} — {gloss}" if gloss else active_entry["definition"]
        else:
            active_entry["definition"] = gloss or f"Roget 1911 conceptual heading #{active_entry['_num']}."
        active_entry.pop("_num", None)
        add_row(active_entry)
        active_entry = None
        active_body_parts = []

    subsec_counter = 0
    subdiv_counter = 0

    for para in paragraphs:
        joined_lines = [l.strip() for l in para if l.strip()]
        if not joined_lines:
            continue
        first = joined_lines[0]
        joined = " ".join(joined_lines)

        # Case 1: Structural heading block (CLASS / DIVISION / SECTION / ALL-CAPS Sub-section / Title Sub-division)
        # Note: sometimes CLASS + DIVISION + SECTION + sub-section appear together in consecutive lines without blank lines!
        if (
            ROMAN_RE.match(first)
            or (
                "—" not in joined
                and (
                    (ALLCAPS_SUBSEC_RE.match(first) and any(c.isalpha() for c in first) and first.upper() == first)
                    or (
                        TITLECASE_SUBDIV_RE.match(first)
                        and len(joined_lines) <= 2
                        and not any(tok in joined for tok in ("N.", "V.", "Adj.", "Adv.", "Phr.", "&c"))
                    )
                )
            )
        ):
            flush_entry()
            i = 0
            while i < len(joined_lines):
                line = joined_lines[i]
                m_rom = ROMAN_RE.match(line)
                if m_rom:
                    kind = m_rom.group(1)
                    numeral = m_rom.group(2)
                    title_line = joined_lines[i + 1] if i + 1 < len(joined_lines) else ""
                    # Only consume next line as title if it's not itself a structural header
                    if title_line and not ROMAN_RE.match(title_line) and not ALLCAPS_SUBSEC_RE.match(title_line):
                        i += 2
                    else:
                        title_line = ""
                        i += 1
                    readable = smart_title(title_line) if title_line else numeral

                    if kind == "CLASS":
                        current_class_id = f"roget_class_{numeral.lower()}"
                        current_class_label = f"Class {numeral}: {readable}"
                        current_division_id = None
                        current_division_label = ""
                        current_section_id = None
                        current_section_label = ""
                        current_subsec_id = None
                        current_subsec_label = ""
                        current_subdiv_id = None
                        current_subdiv_label = ""
                        add_row(
                            {
                                "node_id": current_class_id,
                                "parent_id": root_id,
                                "name": current_class_label,
                                "type": "category",
                                "definition": f"Primary Class {numeral} of Roget's 1911 conceptual classification: {readable}.",
                                "source_url": SOURCE_URL,
                                "rights": RIGHTS_STATEMENT,
                                "difficulty": "",
                                "source_ref": f"Roget 1911 — Class {numeral}",
                            }
                        )
                    elif kind == "DIVISION":
                        parent = current_class_id or root_id
                        current_division_id = f"{parent}_div_{numeral.lower()}"
                        current_division_label = f"Division {numeral}: {readable}"
                        current_section_id = None
                        current_section_label = ""
                        current_subsec_id = None
                        current_subsec_label = ""
                        current_subdiv_id = None
                        current_subdiv_label = ""
                        add_row(
                            {
                                "node_id": current_division_id,
                                "parent_id": parent,
                                "name": current_division_label,
                                "type": "category",
                                "definition": f"Division {numeral} under {current_class_label}: {readable}.",
                                "source_url": SOURCE_URL,
                                "rights": RIGHTS_STATEMENT,
                                "difficulty": "",
                                "source_ref": f"Roget 1911 — {current_class_label} · Division {numeral}",
                            }
                        )
                    elif kind == "SECTION":
                        parent = current_division_id or current_class_id or root_id
                        current_section_id = f"{parent}_sec_{numeral.lower()}"
                        current_section_label = f"Section {numeral}: {readable}"
                        current_subsec_id = None
                        current_subsec_label = ""
                        current_subdiv_id = None
                        current_subdiv_label = ""
                        add_row(
                            {
                                "node_id": current_section_id,
                                "parent_id": parent,
                                "name": current_section_label,
                                "type": "category",
                                "definition": f"Section {numeral} ({readable}) in {current_division_label or current_class_label}.",
                                "source_url": SOURCE_URL,
                                "rights": RIGHTS_STATEMENT,
                                "difficulty": "",
                                "source_ref": f"Roget 1911 — {current_class_label} · Section {numeral}",
                            }
                        )
                    continue

                # ALL-CAPS numbered subsection (e.g., "1. BEING, IN THE ABSTRACT")
                m_sub = ALLCAPS_SUBSEC_RE.match(line)
                if m_sub and any(c.isalpha() for c in line) and line.upper() == line:
                    subsec_counter += 1
                    sub_num = m_sub.group(1)
                    sub_title = smart_title(m_sub.group(2).rstrip("."))
                    parent = current_section_id or current_division_id or current_class_id or root_id
                    current_subsec_id = f"roget_subsec_{subsec_counter:03d}_{slugify(sub_title, 20)}"
                    current_subsec_label = f"{sub_num}. {sub_title}"
                    current_subdiv_id = None
                    current_subdiv_label = ""
                    add_row(
                        {
                            "node_id": current_subsec_id,
                            "parent_id": parent,
                            "name": current_subsec_label,
                            "type": "category",
                            "definition": f"Sub-section {sub_num} ({sub_title}) within {current_section_label}.",
                            "source_url": SOURCE_URL,
                            "rights": RIGHTS_STATEMENT,
                            "difficulty": "",
                            "source_ref": f"Roget 1911 — {current_section_label} · {current_subsec_label}",
                        }
                    )
                    i += 1
                    continue

                # Title-case sub-division (e.g., "1. Vitality in general", "1. Acts of Volition")
                m_sdiv = TITLECASE_SUBDIV_RE.match(line)
                if m_sdiv and "—" not in line:
                    subdiv_counter += 1
                    sd_num = m_sdiv.group(1)
                    sd_title = m_sdiv.group(2).strip().rstrip(".")
                    parent = current_subsec_id or current_section_id or current_class_id or root_id
                    current_subdiv_id = f"roget_subdiv_{subdiv_counter:03d}_{slugify(sd_title, 20)}"
                    current_subdiv_label = f"{sd_num}. {sd_title}"
                    add_row(
                        {
                            "node_id": current_subdiv_id,
                            "parent_id": parent,
                            "name": current_subdiv_label,
                            "type": "category",
                            "definition": f"Sub-division {sd_num} ({sd_title}) under {current_subsec_label or current_section_label}.",
                            "source_url": SOURCE_URL,
                            "rights": RIGHTS_STATEMENT,
                            "difficulty": "",
                            "source_ref": f"Roget 1911 — {current_section_label} · {current_subdiv_label}",
                        }
                    )
                    i += 1
                    continue

                i += 1
            continue

        # Case 2: Numbered Roget Conceptual Heading (e.g. "1. Existence — N. ..." or wrapped heading with em-dash)
        m_entry = ENTRY_START_RE.match(joined)
        if m_entry and "—" in joined and not para[0].startswith("     "):
            num_str = m_entry.group(1)
            rest = m_entry.group(2)
            # Split only at the first em-dash
            head_part, entry_body = rest.split("—", 1)
            head_part = head_part.strip()
            entry_body = entry_body.strip()

            # Extract optional editorial bracket/brace glosses from head_part (e.g., "[Want, or absence of relation.] Irrelation")
            bracket_notes = re.findall(r"\[([^\]]+)\]", head_part)
            clean_name = re.sub(r"\{[^}]*\}", "", head_part)
            clean_name = re.sub(r"\[[^\]]*\]", "", clean_name)
            clean_name = re.sub(r"^[\s.,;:]+|[\s.,;:]+$", "", clean_name)
            clean_name = re.sub(r"\s{2,}", " ", clean_name).strip()
            if not clean_name and bracket_notes:
                clean_name = bracket_notes[0].strip().rstrip(".")

            flush_entry()

            parent_id = (
                current_subdiv_id
                or current_subsec_id
                or current_section_id
                or current_division_id
                or current_class_id
                or root_id
            )

            # Pad numeric part to 4 digits for clean lexicographical node_id ordering
            m_num_split = re.match(r"^(\d+)([a-z]?)$", num_str)
            padded_num = f"{int(m_num_split.group(1)):04d}{m_num_split.group(2)}" if m_num_split else num_str

            trail_parts = [p for p in [current_class_label, current_division_label, current_section_label] if p]
            source_ref = f"Roget 1911 #{num_str} ({' · '.join(trail_parts)})"

            # Historical gloss prefix if the 1911 heading itself carried a clarifying bracketed definition
            prefix_def = "; ".join(n.strip().rstrip(".") for n in bracket_notes if len(n.strip()) > 2)

            active_entry = {
                "_num": num_str,
                "node_id": f"roget_1911_{padded_num}",
                "parent_id": parent_id,
                "name": f"#{num_str} {clean_name}",
                "type": "concept",
                "definition": prefix_def,
                "source_url": SOURCE_URL,
                "rights": RIGHTS_STATEMENT,
                "difficulty": "intermediate",
                "source_ref": source_ref,
            }
            active_body_parts = [entry_body]
            continue

        # Case 3: Continuation lines of an active numbered Roget entry (keep only opening noun/core senses for concise gloss)
        if active_entry is not None and len(" ".join(active_body_parts)) < 360:
            active_body_parts.append(joined)

    flush_entry()
    return rows


def main() -> int:
    source_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/tmp/pg10681.txt")
    out_paths = [
        Path("/home/ubuntu/amalgamate/templates/roget-garden-1911.csv"),
        Path("/home/ubuntu/amalgamate/public/templates/roget-garden-1911.csv"),
    ]
    rows = parse_roget_1911(source_path)

    fieldnames = [
        "node_id",
        "parent_id",
        "name",
        "type",
        "definition",
        "source_url",
        "rights",
        "difficulty",
        "source_ref",
    ]

    for out_path in out_paths:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)

    categories = [r for r in rows if r["type"] == "category"]
    concepts = [r for r in rows if r["type"] == "concept"]

    # Verify integer coverage 1..1000
    int_nums = set()
    for c in concepts:
        m = re.match(r"^#(\d+)", c["name"])
        if m:
            int_nums.add(int(m.group(1)))
    missing = sorted(set(range(1, 1001)) - int_nums)

    # Verify parent integrity & max depth
    by_id = {r["node_id"]: r for r in rows}
    max_depth = 0
    for r in rows:
        d = 0
        cur = r
        seen = {cur["node_id"]}
        while cur["parent_id"]:
            pid = cur["parent_id"]
            if pid not in by_id:
                raise RuntimeError(f"Missing parent {pid} for {cur['node_id']}")
            if pid in seen:
                raise RuntimeError(f"Cycle detected at {pid}")
            seen.add(pid)
            cur = by_id[pid]
            d += 1
        max_depth = max(max_depth, d)

    print(f"Generated {len(rows)} total nodes ({len(categories)} categories, {len(concepts)} concepts)")
    print(f"Max hierarchy depth: {max_depth}")
    print(f"Missing integer headings in 1..1000: {missing}")
    print("Sample rows:")
    for sample in rows[:10]:
        print(f"  [{sample['type']:8s}] {sample['node_id']} <- {sample['parent_id'] or '(root)'} :: {sample['name']}")
    return 0 if not missing else 1


if __name__ == "__main__":
    raise SystemExit(main())
