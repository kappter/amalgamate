# The Roget Garden — Source Edition & Public-Domain Verification

## Verified Historical Source Edition

- **Title:** *Roget's Thesaurus of English Words and Phrases* (1911 Edition)
- **Original Author:** Peter Mark Roget (1779–1869), first published 1852
- **1911 Print Edition:** Thomas Y. Crowell Company, New York (1911), revised and edited by C. O. Sylvester Mawson (1870–1938), following earlier revisions by John Lewis Roget (1828–1908)
- **Verified Digital Public-Domain Source:**
  - Project Gutenberg eBook #10681: <https://www.gutenberg.org/ebooks/10681> (produced by L. John Old from Project Gutenberg eBook #22)
  - Project Gutenberg eBook #22: <https://www.gutenberg.org/ebooks/22> (transcribed in 1991 by MICRA, Inc. from the 1911 Thomas Y. Crowell edition)

## Legal & Reuse Verification Summary

1. **Historical Public-Domain Status:** The printed 1911 Thomas Y. Crowell edition was published prior to the U.S. public-domain cutoff (1931) and is in the public domain in the United States. In addition, all named historical authors and editors of the 1911 edition died more than 70 years ago (Peter Mark Roget, d. 1869; John Lewis Roget, d. 1908; C. O. Sylvester Mawson, d. 1938).
2. **Electronic Transcription Dedication:** In the preamble of eBook #22, MICRA, Inc. explicitly disclaims all proprietary rights over its electronic transcription:
   > *"MICRA, Inc. makes no proprietary claims regarding this electronic version of the 1911 thesaurus. If the 1911 work is currently public domain, this electronic version can also be treated as public domain."*
3. **Project Gutenberg Trademark Hygiene:** In compliance with Project Gutenberg's trademark policy, all Project Gutenberg headers, footers, and trademark notices were excluded when generating `roget-garden-1911.csv`. The CSV contains solely the derived public-domain 1911 historical taxonomy, numbering, and concise headword glosses, accompanied by bibliographic attribution in `source_url`, `rights`, and `source_ref`.
4. **No Proprietary Modern Editions Used:** No modern copyrighted editions of Roget's Thesaurus were consulted, copied, or derived from.

## Conversion & Non-Hardcoding Guarantee

- Generated deterministically by `scripts/build_roget_garden_csv.py` using the exact same universal 9-column CSV contract available to every Amalgamator user:
  `node_id,parent_id,name,type,definition,source_url,rights,difficulty,source_ref`
- **Hierarchy preserved:** 1 root node, 6 Classes (Class I–VI), 4 Divisions (within Classes IV and V), 39 Sections, Sub-sections, Sub-divisions, and all 1,000 original numbered headings (`#1 Existence` through `#1000 Temple`) plus 43 historical sub-entries (`1,184` total nodes: `141` categories and `1,043` concepts; maximum depth `6`).
- **Never hardcoded into the application:** `roget-garden-1911.csv` is distributed purely as an external CSV template file (`templates/roget-garden-1911.csv` and `public/templates/roget-garden-1911.csv`) that authorized users inspect, customize in Google Sheets if desired, and import through the universal Seed Engine CSV importer.
