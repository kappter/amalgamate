export interface RawCsvRecord {
  /** 1-based physical line number where this CSV record began */
  rowNumber: number;
  fields: string[];
}

export interface ParsedCsvResult {
  headers: string[];
  records: RawCsvRecord[];
  syntaxErrors: Array<{ rowNumber: number; message: string }>;
}

/**
 * RFC 4180 compliant streaming-style CSV parser supporting UTF-8 BOM,
 * full Unicode characters, quoted fields containing commas, escaped double
 * quotes (""), and embedded CRLF/LF newlines inside quoted fields.
 */
export function parseCsvText(input: string): ParsedCsvResult {
  // Strip UTF-8 BOM if present
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;

  const records: RawCsvRecord[] = [];
  const syntaxErrors: Array<{ rowNumber: number; message: string }> = [];

  let currentFields: string[] = [];
  let currentValue = "";
  let inQuotes = false;
  let fieldStart = true;
  let quoteClosed = false;
  let lineNumber = 1;
  let recordStartLine = 1;

  const pushRecord = () => {
    currentFields.push(currentValue);
    // Ignore completely blank trailing lines
    const isCompletelyBlank =
      currentFields.length === 1 && currentFields[0].trim() === "";
    if (!isCompletelyBlank) {
      records.push({
        rowNumber: recordStartLine,
        fields: currentFields,
      });
    }
    currentFields = [];
    currentValue = "";
    fieldStart = true;
    quoteClosed = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = text[i + 1];
        if (next === '"') {
          // Escaped double-quote inside quoted field
          currentValue += '"';
          i += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        if (ch === "\r") {
          if (text[i + 1] === "\n") {
            currentValue += "\n";
            i += 1;
          } else {
            currentValue += "\n";
          }
          lineNumber += 1;
        } else if (ch === "\n") {
          currentValue += "\n";
          lineNumber += 1;
        } else {
          currentValue += ch;
        }
      }
      continue;
    }

    if (quoteClosed) {
      if (ch === ",") {
        currentFields.push(currentValue);
        currentValue = "";
        fieldStart = true;
        quoteClosed = false;
        continue;
      }
      if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && text[i + 1] === "\n") {
          i += 1;
        }
        pushRecord();
        lineNumber += 1;
        recordStartLine = lineNumber;
        continue;
      }
      if (ch === " " || ch === "\t") {
        // Tolerate benign trailing whitespace after closing quote
        continue;
      }
      syntaxErrors.push({
        rowNumber: recordStartLine,
        message: `Unexpected character "${ch}" after closing quote in CSV record starting on line ${recordStartLine}.`,
      });
      // Recover by appending and continuing
      currentValue += ch;
      quoteClosed = false;
      continue;
    }

    if (fieldStart && ch === '"') {
      inQuotes = true;
      fieldStart = false;
      continue;
    }

    if (ch === ",") {
      currentFields.push(currentValue);
      currentValue = "";
      fieldStart = true;
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      pushRecord();
      lineNumber += 1;
      recordStartLine = lineNumber;
      continue;
    }

    if (fieldStart && ch === '"') {
      inQuotes = true;
      fieldStart = false;
      continue;
    }

    currentValue += ch;
    fieldStart = false;
  }

  if (inQuotes) {
    syntaxErrors.push({
      rowNumber: recordStartLine,
      message: `Unclosed quoted field in CSV record starting on line ${recordStartLine}.`,
    });
  }

  if (currentFields.length > 0 || currentValue.length > 0) {
    pushRecord();
  }

  if (records.length === 0) {
    return { headers: [], records: [], syntaxErrors };
  }

  const [headerRecord, ...dataRecords] = records;
  const headers = headerRecord.fields.map((h) => h.trim().toLowerCase());
  return {
    headers,
    records: dataRecords,
    syntaxErrors,
  };
}

export function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function generateStarterCsvTemplate(): string {
  const header =
    "node_id,parent_id,name,type,definition,source_url,rights,difficulty,source_ref";
  const rows = [
    [
      "root_atlas",
      "",
      "My Concept Atlas",
      "category",
      "Root branch for an imported conceptual hierarchy.",
      "https://example.org/atlas",
      "CC0-1.0 / Public Domain",
      "",
      "Atlas Root",
    ],
    [
      "cat_foundations",
      "root_atlas",
      "Foundational Ideas",
      "category",
      "Core principles and organizing concepts.",
      "https://example.org/atlas",
      "CC0-1.0 / Public Domain",
      "",
      "Chapter 1",
    ],
    [
      "con_emergence",
      "cat_foundations",
      "Emergence",
      "concept",
      "Complex macroscopic properties arising from simple local interactions among simpler parts.",
      "https://en.wikipedia.org/wiki/Emergence",
      "CC-BY-SA-4.0",
      "foundational",
      "Chapter 1.1",
    ],
    [
      "con_resonance",
      "cat_foundations",
      "Resonance",
      "concept",
      "Amplified oscillation occurring when a driving frequency matches a system's natural frequency.",
      "https://en.wikipedia.org/wiki/Resonance",
      "CC-BY-SA-4.0",
      "foundational",
      "Chapter 1.2",
    ],
  ];
  return [
    header,
    ...rows.map((cols) => cols.map(escapeCsvCell).join(",")),
  ].join("\n") + "\n";
}

export async function computeTextSha256Hex(text: string): Promise<string> {
  if (
    typeof crypto !== "undefined" &&
    crypto.subtle &&
    typeof TextEncoder !== "undefined"
  ) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Deterministic lightweight fallback hash for non-subtle test runtimes
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, "0") +
    (h1 >>> 0).toString(16).padStart(8, "0")
  );
}
