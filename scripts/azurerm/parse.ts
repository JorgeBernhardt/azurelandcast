/** Reads an azurerm resource page (Markdown) and returns what it documents about replacement. */
export type Effect = "replace" | "conditional" | "update";
export interface ParsedDoc { name: string; importId?: string; properties: Record<string, Effect> }

// "Changing this forces a new X to be created" and close variants: always replaces.
const ALWAYS = /^(?:changing|modifying|updating) (?:this(?: (?:field|value|property|setting|block))?|the [\w/]+|`[^`]+`) (?:forces?|will force) (?:a|an|the) (?:new\b|replacement|recreation)/i;
// Any other sentence that talks about a replacement: it depends on the values involved.
const MENTIONS = /\b(?:forc\w+|trigger\w*|requir\w+|caus\w+)\b.{0,60}?\b(?:new [^.]{1,80} to be|new resource|creation of a new|force new|re-?creat\w+|replacement)|\b(?:will be|must be|marked for) (?:re-?creat\w+)|\bre-?creation will be\b|\bforces a new\b/i;
const ACTION = /\b(?:chang|modif|updat|remov|reduc|decreas|increas|shrink|downgrad|upgrad|disabl|enabl|unset|adding|switch|migrat|specified|must be as same as|setting|created without|doing so)/i;
const LIMITS = /\b(?:when|unless|except|if|from|once|between|only)\b/i;
const NEGATED = /\b(?:not|without)\b.{0,30}(?:forc|trigger|requir|recreat)/i;

const PROPERTY = /^\s*[*-]\s+`([a-z][a-z0-9_]*)`\s*[-–:]?\s*(.*)$/;
const LIST_HEADER = /^(?:an?|the|each|one)?\s*((?:`[a-z0-9_]+`(?:,| and| or|,? and|,? or)?\s*)+)(.*)$/i;

function sentences(text: string): string[] {
  // Code spans may hold dots ("1.2"), and "e.g." is not the end of a sentence.
  return text
    .replace(/`[^`]*`/g, (c) => c.replace(/\./g, "\u0001"))
    .replace(/\b(e\.g|i\.e|etc)\./gi, (c) => c.replace(/\./g, "\u0001"))
    .replace(/\]\([^)]*\)/g, "]")
    // Some pages miss the full stop before "Changing this…".
    .split(/(?<=[.?!])\s+|\s+(?=(?:Changing|Modifying) (?:this|the) )/)
    .map((s) => s.replace(/^[-~!>\s]*(?:\*\*note:?\*\*:?)?\s*/i, "").trim())
    .filter(Boolean);
}

export function effectOf(description: string, notes: string[] = []): Effect {
  let conditional = false;
  for (const s of sentences(description)) {
    if (ALWAYS.test(s)) {
      if (!LIMITS.test(s)) return "replace";
      conditional = true;
    } else if (MENTIONS.test(s) && ACTION.test(s)) conditional = true;
  }
  for (const note of notes)
    for (const s of sentences(note))
      if (ALWAYS.test(s) && !LIMITS.test(s)) return "replace";
      else if (MENTIONS.test(s) && ACTION.test(s)) conditional = true;
      else if (NEGATED.test(s) && LIMITS.test(s)) conditional = true;
  return conditional ? "conditional" : "update";
}

/** The ID in the example of the Import section: `terraform import azurerm_x.example /subscriptions/…` */
export function importIdOf(markdown: string, name: string): string | undefined {
  for (const [, type, , id] of markdown.matchAll(/^\s*terraform import +['"]?(azurerm_\w+)\.[^\s]+ +(['"]?)(.+?)\2[ \t]*$/gm)) if (type === name) return id;
  return undefined;
}

/** `path` gives the name: some pages carry the title of another resource. */
export function parseDoc(markdown: string, path: string): ParsedDoc | undefined {
  const name = `azurerm_${path.split("/").at(-1)!.split(".")[0]}`;
  const lines = markdown.replace(/<!--[\s\S]*?-->/g, "").replace(/^```[\s\S]*?^```/gm, "").split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+Arguments?(?:\s+References?)?\s*$/i.test(l));
  if (start < 0) return undefined;

  const found = new Map<string, { description: string; notes: string[] }>();
  let blocks = [""];
  let current: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    if (!line.trim()) continue;
    const property = PROPERTY.exec(line);
    if (property) {
      const [, key, text] = property as unknown as [string, string, string];
      const nested = /^\s{2,}/.test(line) && current.length > 0 && !/^\((?:required|optional)/i.test(text);
      // Nested bullets without (Required)/(Optional) list allowed values, not properties.
      if (nested) continue;
      current = blocks.map((b) => (b ? `${b}.${key}` : key));
      for (const path of current) {
        const known = found.get(path);
        if (known) known.notes.push(text); else found.set(path, { description: text, notes: [] });
      }
      continue;
    }
    const header = LIST_HEADER.exec(line.trim());
    if (header && /block|support/i.test(header[2]!) && /support|contain|following|take|propert/i.test(header[2]!) && /:\.?:?\s*$/.test(line)) {
      blocks = [...header[1]!.matchAll(/`([a-z0-9_]+)`/g)].map((m) => m[1]!);
      current = [];
      continue;
    }
    for (const path of current) found.get(path)!.notes.push(line);
  }
  if (!found.size) return undefined;
  const importId = importIdOf(markdown, name);
  return {
    name, ...(importId ? { importId } : {}),
    properties: Object.fromEntries([...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, effectOf(v.description, v.notes)])),
  };
}
