/** Finds the lines of Terraform code that a change affects. A light reader of HCL, not a full parser. */
import { samePath, type Advice } from "./advice";

export interface CodeLine { text: string; state: "same" | "old" | "new"; notes: Advice[] }

const noStrings = (line: string) => line.replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/(?:#|\/\/).*$/, "");
const matches = (advice: string, path: string[]) =>
  advice !== "" && (advice.includes(".") ? path.length > 1 && samePath(advice, path.join(".")) : path.length === 1 && path[0] === advice);

export function annotate(code: string, adviceFor: (resource: string) => Advice[]): CodeLine[] {
  const out: CodeLine[] = [];
  const stack: string[] = [];
  let resource: { advice: Advice[]; seen: Set<Advice>; head: CodeLine } | undefined;
  let heredoc = "";
  for (const text of code.replace(/\t/g, "  ").split(/\r?\n/)) {
    const line: CodeLine = { text, state: "same", notes: [] };
    out.push(line);
    if (heredoc) { if (text.trim() === heredoc) heredoc = ""; continue; }
    const bare = noStrings(text);
    const open = /^\s*resource\s+"azurerm_([a-z0-9_]+)"\s+"[^"]+"\s*\{/.exec(text);
    if (open && !stack.length) {
      resource = { advice: adviceFor(open[1]!), seen: new Set(), head: line };
      line.notes.push(...resource.advice.filter((a) => a.path === ""));
      stack.push("");
    } else {
      const attribute = /^\s*([a-z][a-z0-9_]*)\s*=(?!=)/.exec(bare);
      const block = /^\s*(?:dynamic\s+"([a-z0-9_]+)"|([a-z][a-z0-9_]*))\s*\{/.exec(text);
      const name = attribute?.[1] ?? block?.[1] ?? block?.[2];
      const path = [...stack.slice(1), name ?? ""].filter((s) => s && s !== "content" && !s.startsWith("="));
      if (resource && name && !stack.some((s) => s.startsWith("="))) {
        for (const a of resource.advice) if (matches(a.path, path)) { resource.seen.add(a); if (a.whenMissing === undefined) line.notes.push(a); }
        const rename = line.notes.find((a) => a.renamed && a.use.length === 1 && attribute);
        if (rename) {
          line.state = "old";
          out.push({ text: text.replace(name, rename.use[0]!.split(".").at(-1)!), state: "new", notes: line.notes });
          line.notes = [];
        }
      }
      for (const ch of bare.replace(/\$\{[^}]*\}/g, "")) {
        if (ch === "{") stack.push(attribute ? `=${name}` : name ?? "");
        else if (ch === "}") {
          stack.pop();
          if (!stack.length && resource) {
            const { advice, seen, head } = resource;
            head.notes.push(...advice.filter((a) => a.whenMissing && !seen.has(a)));
            resource = undefined;
          }
        }
      }
    }
    heredoc = /<<[-~]?\s*"?([A-Za-z_]\w*)"?\s*$/.exec(text)?.[1] ?? "";
  }
  return out;
}

/** An example with only the properties that change, for readers who have not pasted their code. */
export function sampleCode(resource: string, advice: Advice[]): string {
  interface Node { [name: string]: Node | null }
  const root: Node = {};
  for (const a of advice) {
    if (!a.path || a.group === "new" || a.whenMissing) continue;
    const parts = a.path.split(".");
    let node = root;
    parts.forEach((p, i) => {
      if (i === parts.length - 1) node[p] ??= /\bblock\b/.test(a.text) && !a.renamed && /removed/.test(a.text) ? {} : null;
      else node = (node[p] ??= {}) as Node;
    });
  }
  const print = (node: Node, pad: string): string =>
    Object.entries(node).map(([k, v]) => (v ? `${pad}${k} {\n${print(v, pad + "  ")}${pad}}\n` : `${pad}${k} = …\n`)).join("");
  return `resource "azurerm_${resource}" "example" {\n${print(root, "  ")}}`;
}
