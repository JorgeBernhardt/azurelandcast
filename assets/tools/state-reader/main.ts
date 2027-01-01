import { codeBlock } from "../../lib/code";
import { el, svg } from "../../lib/dom";
import { adviseResource, countOf, type Advice } from "../azurerm-changes/advice";
import { importFiles } from "../azurerm-changes/import";
import type { ChangeData } from "../azurerm-changes/logic";
import { breaks, changes, link, mark, rangePicker } from "../azurerm-changes/views";
import { affects, decode, forget, goesWith, readState, replacing, secretsOf, unlinked, valueOf, type Item, type Rules, type State, type Value } from "./logic";
import { SAMPLE } from "./sample";

const data = JSON.parse(document.getElementById("data")!.textContent!) as ChangeData & { rules: Rules };
const { versions } = data;
const rules = new Map(data.rules.map((r) => [r[0], r]));
const history = new Map(data.resources.map((r) => [r[0], r]));

const GATES = {
  import: { name: "Import", text: "Move a resource to another state" },
  write: { name: "Write", text: "Know which of its values recreate it" },
  upgrade: { name: "Upgrade", text: "See what a new azurerm version changes" },
  destroy: { name: "Destroy", text: "See what goes with it" },
} as const;
type Gate = keyof typeof GATES;

const root = document.getElementById("tool")!;
let state: State | undefined;
let chosen: Item | undefined;
let gate: Gate = "upgrade";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const code = (text: string, className = "") => el("code", { className }, ...breaks(text));

/* What each gate says about one resource. */
const adviceOf = new Map<Item, Advice[]>();
function advice(item: Item): Advice[] {
  const known = history.get(item.slug);
  if (!known) return [];
  if (!adviceOf.has(item)) adviceOf.set(item, affects(item, adviseResource(data, known, range.from, range.to)));
  return adviceOf.get(item)!;
}
const todo = (item: Item) => countOf(advice(item), "edit") + countOf(advice(item), "careful");
const weight: Record<Gate, (i: Item) => number> = {
  import: (i) => (rules.get(i.slug)?.[1] ? 1 : 0),
  write: (i) => replacing(i, rules.get(i.slug)).always.length,
  upgrade: (i) => countOf(advice(i), "edit") * 100 + countOf(advice(i), "careful"),
  destroy: (i) => goesWith(state!, i).length,
};
function note(item: Item): (Node | string)[] {
  if (item.data) return ["only read"];
  if (!item.slug) return ["not azurerm"];
  if (!rules.has(item.slug)) return ["not in the docs"];
  switch (gate) {
    case "import": return [weight.import(item) ? "can move" : "no import"];
    case "write": return [plural(weight.write(item), "value")];
    case "destroy": { const n = weight.destroy(item); return [n ? `takes ${n} more` : "only itself"]; }
    case "upgrade": {
      const marks = (["edit", "careful"] as const).filter((g) => countOf(advice(item), g));
      return marks.length ? marks.map((g) => el("span", {}, mark(g), el("span", { className: "sr" }, g === "edit" ? "change your code: " : "be careful: "), String(countOf(advice(item), g)))) : ["no changes"];
    }
  }
}
function headline(): string {
  const mine = state!.items.filter((i) => rules.has(i.slug));
  const of = `of ${plural(mine.length, "azurerm resource")}`;
  switch (gate) {
    case "import": return `${mine.filter(weight.import).length} ${of} can move to another state.`;
    case "write": return "Changing some of these values recreates the resource.";
    case "destroy": return "Choose what you want to destroy, and see what it takes with it.";
    case "upgrade": { const n = mine.filter(todo).length; return range.from === range.to ? "Choose two different versions." : n ? `${n} ${of} need a look before you upgrade.` : "We found nothing that affects these resources."; }
  }
}

/* The list: resource groups, and inside them each resource under its parent. */
const rows = new Map<string, HTMLButtonElement>();
const list = el("div", { className: "holdings" });
function drawList(): void {
  rows.clear();
  const groups = new Map<string, Item[]>();
  for (const i of state!.items) { const g = i.data ? "Data sources" : i.group || "Outside a resource group"; groups.set(g, [...(groups.get(g) ?? []), i]); }
  list.replaceChildren(...[...groups].map(([name, items]) => el("section", {}, el("h3", {}, ...breaks(name)), el("ul", {}, ...items.map((item) => {
    const b = el("button", { type: "button", className: `holding d${Math.min(3, item.depth)}` },
      el("b", {}, ...breaks(item.name)), el("span", { className: "note" }, ...note(item)), el("small", {}, ...breaks(item.address)), el("span", { className: "tie" }));
    b.onclick = () => { choose(item); if (matchMedia("(max-width:52rem)").matches) detail.scrollIntoView(); };
    rows.set(item.address, b);
    return el("li", {}, b);
  })))));
  drawTies();
}
/** The chosen resource, and a line to everything it is tied to. */
function drawTies(): void {
  list.querySelector("svg")?.remove();
  for (const [address, b] of rows) {
    const needs = chosen!.needs.includes(address);
    const needed = chosen!.neededBy.includes(address);
    b.setAttribute("aria-pressed", String(address === chosen!.address));
    b.querySelector(".tie")!.textContent = needs ? "used by it" : needed ? "depends on it" : "";
  }
  const box = list.getBoundingClientRect();
  const middle = (address: string) => { const r = rows.get(address)!.getBoundingClientRect(); return r.top - box.top + r.height / 2; };
  const node = svg("svg", { class: "ties", width: 40, height: box.height, viewBox: `0 0 40 ${box.height}`, "aria-hidden": "true" });
  const from = middle(chosen!.address);
  for (const [kind, others] of [["needs", chosen!.needs], ["needed", chosen!.neededBy]] as const) for (const a of others) {
    const to = middle(a);
    const reach = 36 - Math.min(32, 8 + Math.abs(to - from) / 12);
    node.append(svg("path", { class: kind, d: `M38 ${from}C${reach} ${from} ${reach} ${to} 38 ${to}` }), svg("circle", { class: kind, cx: 37, cy: to, r: 3 }));
  }
  node.append(svg("circle", { class: "origin", cx: 36, cy: from, r: 4 }));
  list.append(node);
}

/* The chosen resource. */
const values = (items: Value[]) => el("dl", { className: "values" }, ...items.flatMap((v) => [el("dt", {}, code(v.path)), el("dd", {}, v.secret ? el("em", {}, "secret, not shown") : v.text)]));
const names = (items: Item[]) => el("ol", { className: "order" }, ...items.map((i) => el("li", {}, el("b", {}, i.name), " ", el("small", {}, ...breaks(i.address)))));
const open = (item: Item, hash: string, text: string) => el("p", {}, el("a", { href: `/azurerm/${item.slug}/${hash}` }, text));
const unhandled = (item: Item) => el("p", {}, item.data ? "A data source only reads from Azure. There is nothing to import, upgrade or destroy." : item.slug ? "We did not find this resource in the provider docs." : "This site only knows the azurerm provider.");

const DETAIL: Record<Gate, (item: Item) => (Node | string)[]> = {
  import: (item) => {
    if (!weight.import(item)) return [el("p", {}, "The provider docs don’t say how to import this resource.")];
    const keyed = item.address !== item.block;
    return [el("h3", {}, "1. Bring it into the other project"), el("p", {}, "Add this next to its code, and check that the plan imports it without changes."), ...importFiles(item.type, item.id).map(codeBlock),
      el("h3", {}, "2. Let this project forget it"), el("p", {}, keyed ? "Take its key out of your code and run this. Azure keeps the resource." : "Replace its resource block with this one and apply. Azure keeps the resource. It needs Terraform 1.7 or later."), codeBlock(forget(item)),
      open(item, `#id=${encodeURIComponent(item.id)}`, `Open the import of ${item.type}`)];
  },
  write: (item) => {
    const { always, sometimes } = replacing(item, rules.get(item.slug));
    return [...(always.length ? [el("h3", {}, el("i", { className: "key replace" }), "Change one of these and Terraform recreates it"), values(always)] : [el("p", {}, "We found no value that recreates it.")]),
      ...(sometimes.length ? [el("h3", {}, el("i", { className: "key conditional" }), "These can recreate it, depending on the new value"), values(sometimes)] : []),
      open(item, "#write", `See every property of ${item.type}`)];
  },
  upgrade: (item) => {
    const mine = advice(item);
    const now = [...new Set(mine.map((a) => a.path))].flatMap((p) => { const v = p && valueOf(item, p); return v && v.text !== "block" ? [v] : []; });
    return [...(mine.length ? [...changes(mine, versions), ...(now.length ? [el("h3", {}, "What your state has now"), values(now)] : []), el("p", { className: "hint" }, "A state has every value, also the ones you never wrote. Check which of these are in your code.")] : [el("p", {}, "Nothing between these two versions affects the values it has.")]),
      el("p", {}, "Every change of ", link(item.slug))];
  },
  destroy: (item) => {
    const before = goesWith(state!, item);
    const loose = unlinked(state!, item);
    const kept = item.slug === "key_vault" && valueOf(item, "purge_protection_enabled")?.text === "true";
    return [...(before.length ? [el("h3", {}, `Terraform destroys ${before.length === 1 ? "this one" : `these ${before.length}`} first`), names(before), el("p", { className: "hint" }, "They depend on it, directly or through others. To keep one, remove that reference from your code first.")] : [el("p", {}, "Nothing else in this state depends on it.")]),
      ...(loose.length ? [el("h3", {}, "Also inside it in Azure"), names(loose), el("p", { className: "warning" }, "Terraform does not know that these depend on it. Destroying it can fail, or take them with it.")] : []),
      ...(kept ? [el("h3", {}, "Azure keeps it for a while"), el("p", {}, `Purge protection is on. The deleted vault stays for ${valueOf(item, "soft_delete_retention_days")?.text ?? "90"} days, and its name cannot be used again until then.`)] : []),
      el("p", {}, "To stop managing it and leave it in Azure, use ", (() => { const b = el("button", { type: "button", className: "quiet" }, "Import"); b.onclick = () => go("import"); return b; })(), ".")];
  },
};
const detail = el("article", { className: "detail" });
function drawDetail(): void {
  const item = chosen!;
  const secrets = secretsOf(item);
  const status = [...(item.tainted ? ["It is marked as tainted: the next apply destroys it and creates it again."] : []), ...(item.deposed ? ["An old copy of it is still waiting to be destroyed."] : [])];
  detail.replaceChildren(el("h2", {}, ...breaks(item.name)), el("p", { className: "where" }, code(item.address)),
    ...status.map((s) => el("p", { className: "warning" }, s)),
    ...(secrets.length ? [el("details", {}, el("summary", {}, `${plural(secrets.length, "secret value")} in plain text`), el("ul", {}, ...secrets.map((s) => el("li", {}, code(s)))))] : []),
    ...(!rules.has(item.slug) ? [unhandled(item)] : DETAIL[gate](item)));
}
function choose(item: Item): void { chosen = item; drawDetail(); drawTies(); }

/* The gates look at the whole state; the list and the detail follow them. */
const range = rangePicker(versions, () => { adviceOf.clear(); render(); }, "Your state");
const title = el("h2", { className: "verdict" });
const gates = el("div", { className: "board gates four" });
gates.setAttribute("role", "group");
gates.setAttribute("aria-label", "Where to?");
const flaps = (text: string) => { const f = el("span", { className: "flaps" }, ...[...text.toUpperCase()].map((c) => el("i", {}, c))); f.setAttribute("aria-hidden", "true"); return f; };
for (const id of Object.keys(GATES) as Gate[]) {
  const b = el("button", { type: "button" }, el("span", { className: "sr" }, GATES[id].name), flaps(GATES[id].name), el("span", {}, GATES[id].text));
  b.dataset.gate = id;
  b.onclick = () => go(id);
  gates.append(b);
}
function go(id: Gate): void { gate = id; render(); }
function render(): void {
  for (const b of gates.querySelectorAll<HTMLElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.gate === gate));
  range.element.hidden = gate !== "upgrade";
  title.textContent = headline();
  drawList();
  drawDetail();
}

/* What stands out in the whole file, before choosing anything. */
function summary(s: State): HTMLElement {
  const managed = s.items.filter((i) => !i.data);
  const groups = new Set(managed.map((i) => i.group.toLowerCase()).filter(Boolean)).size;
  const holders = s.items.filter((i) => secretsOf(i).length);
  const secrets = holders.reduce((n, i) => n + secretsOf(i).length, 0) + s.outputs.length;
  const tainted = managed.filter((i) => i.tainted);
  const go = (i: Item) => { const b = el("button", { type: "button", className: "quiet" }, i.name); b.onclick = () => { choose(i); detail.scrollIntoView({ block: "nearest" }); }; return b; };
  const clear = el("button", { type: "button", className: "quiet" }, "Close this state");
  clear.onclick = start;
  return el("div", { className: "summary" },
    el("div", { className: "bar" }, el("h2", {}, `${plural(managed.length, "resource")} in ${plural(groups, "resource group")}`), clear),
    el("p", { className: "facts" }, [s.terraform && `Terraform ${s.terraform}`, `serial ${s.serial}`, s.subscriptions > 1 && `${s.subscriptions} subscriptions`, s.items.length > managed.length && plural(s.items.length - managed.length, "data source")].filter(Boolean).join(", ")),
    el("ul", { className: "findings" },
      ...(secrets ? [el("li", {}, mark("careful"), el("div", {}, el("b", {}, `${plural(secrets, "secret")} in plain text`), el("p", {}, "Anyone who can read this file can read them. Keep it in a remote backend that only the pipeline and a few people can open."),
        el("details", {}, el("summary", {}, "Where they are"), el("ul", {}, ...holders.map((i) => el("li", {}, go(i), " ", ...secretsOf(i).flatMap((p, k) => [...(k ? [", "] : []), code(p)]))), ...s.outputs.map((o) => el("li", {}, "Output ", code(o)))))))] : []),
      ...(tainted.length ? [el("li", {}, mark("careful"), el("div", {}, el("b", {}, `${plural(tainted.length, "resource")} to recreate`), el("p", {}, ...tainted.flatMap((i, k) => [...(k ? [", "] : []), go(i)]), `: marked as tainted, so the next apply destroys ${tainted.length === 1 ? "it and creates it" : "them and creates them"} again.`)))] : [])));
}

/* Opening a state. The text is never put on the page. */
const error = el("p", { className: "warning", hidden: true });
error.setAttribute("role", "alert");
function read(text: string): void {
  let next: State;
  try { next = readState(text); if (!next.items.length) throw new Error("This state has no resources."); } catch (e) { error.textContent = (e as Error).message; error.hidden = false; return; }
  state = next;
  adviceOf.clear();
  error.hidden = true;
  const heaviest = (items: Item[]) => items.reduce((a, b) => (weight[gate](b) > weight[gate](a) ? b : a), items[0]!);
  chosen = heaviest(state.items);
  root.replaceChildren(summary(state), gates, title, range.element, el("div", { className: "manifest" }, list, detail));
  render();
}
const openFile = async (file: File | undefined) => { if (file) read(decode(new Uint8Array(await file.arrayBuffer()))); };
function start(): void {
  state = chosen = undefined;
  adviceOf.clear();
  rows.clear();
  list.replaceChildren();
  detail.replaceChildren();
  error.hidden = true;
  const file = el("input", { type: "file", id: "file", accept: ".tfstate,.json,.backup" });
  file.onchange = () => { void openFile(file.files?.[0]); file.value = ""; };
  const paste = el("textarea", { id: "state", rows: 2, spellcheck: false, autocomplete: "off", placeholder: "The text will not appear here" });
  paste.onpaste = (e) => { e.preventDefault(); read(e.clipboardData?.getData("text") ?? ""); };
  paste.oninput = () => { const text = paste.value; paste.value = ""; read(text); };
  const example = el("button", { type: "button", className: "quiet", id: "example" }, "Open an example");
  example.onclick = () => read(SAMPLE);
  root.replaceChildren(el("div", { className: "drop" },
    el("div", {}, el("label", { htmlFor: "file" }, "Open your state, or drop it here"), file),
    el("div", {}, el("label", { htmlFor: "state" }, "Or paste it"), paste),
    el("p", {}, "It is read in your browser and never sent. Secret values are not shown."), error, example));
}
root.ondragover = (e) => e.preventDefault();
root.ondrop = (e) => { e.preventDefault(); void openFile(e.dataTransfer?.files[0]); };
let width = 0;
new ResizeObserver(() => { if (state && list.clientWidth !== width) { width = list.clientWidth; drawTies(); } }).observe(list);
start();
