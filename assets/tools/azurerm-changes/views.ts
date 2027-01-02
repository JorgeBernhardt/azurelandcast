/** What the pages of the explorer draw. Each part returns elements; none keeps state. */
import { carried, isOurs, keep, readAddress } from "../../lib/address";
import { el, svg } from "../../lib/dom";
import { countOf, GROUPS, stopsOf, worst, type Advice, type Group } from "./advice";
import type { CodeLine } from "./code";
import type { Effect, ResourceData } from "./logic";

export const VIEWS = { changes: "Changes", code: "In my code" } as const;
export type View = keyof typeof VIEWS;
export const EFFECT: Record<Effect, string> = { replace: "Replaces", conditional: "Sometimes replaces", update: "In place" };
export const GROUP: Record<Group, { title: string; hint: string }> = {
  edit: { title: "Change your code", hint: "Before you upgrade" },
  careful: { title: "Be careful", hint: "New defaults, or changes that can recreate the resource" },
  easier: { title: "Easier than before", hint: "Fewer changes recreate the resource" },
  new: { title: "New", hint: "Nothing to do" },
};
const REPO = "https://github.com/hashicorp/terraform-provider-azurerm";

/** The mark of each action: full, half or hollow. The same one in every drawing. */
export const mark = (g: Group) => el("i", { className: `mark ${g}` });
const key = (effect: Effect) => el("i", { className: `key ${effect}` });
/** Long names break after an underscore or a dot, never inside a word. */
export const breaks = (text: string) => text.split(/(?<=[_.])/).flatMap((part, i) => [...(i ? [el("wbr")] : []), part]);
export const link = (name: string) => el("a", { href: `/azurerm/${name}/${carried(location.hash)}` }, ...breaks(`azurerm_${name}`));
/** `code` in backticks becomes <code>; the rest stays as text. */
const prose = (text: string, links: string[] = []) => text.split(/`([^`]+)`/).map((part, i, all) => (i % 2 ? el("code", {}, ...(links.includes(part) && part.startsWith("azurerm_") ? [link(part.slice(8))] : breaks(part))) : i < all.length - 1 && /[a-z]$/i.test(part) ? `${part} ` : part));
const parentOf = (path: string) => path.slice(0, path.lastIndexOf(".") + 1);
const sentence = (text: string) => { const t = text.charAt(0).toUpperCase() + text.slice(1); return /[.!?]$/.test(t) ? t : `${t}.`; };
/** When the note already says "a → b", the long sentence of the guide adds nothing. */
const short = (a: Advice) => a.source === "guide" && !/\.\s+[A-Z]/.test(a.text) && /\b(?:removed|renamed|superseded)\b/i.test(a.text);

interface LineOptions { from: number; to: number; width: number; mini?: boolean; chosen?: number; choose?: (v: number) => void }
/** One line of releases, with a mark where something changes. Small in a list of resources. */
export function line(advice: Advice[], versions: string[], { from, to, width, mini, chosen, choose }: LineOptions): SVGSVGElement {
  const r = mini ? 4.5 : 9;
  const pad = mini ? 6 : 24;
  const y = mini ? 9 : 40;
  const x = (v: number) => pad + ((v - from) / Math.max(1, to - from)) * (width - 2 * pad);
  const stops = stopsOf(advice);
  const node = svg("svg", { class: `track-line${mini ? " mini" : ""}`, width, height: mini ? 18 : 92, viewBox: `0 0 ${width} ${mini ? 18 : 92}` });
  if (mini) node.setAttribute("aria-hidden", "true");
  else { node.setAttribute("role", "group"); node.setAttribute("aria-label", "Releases between the two versions"); }
  node.append(svg("line", { class: "rail", x1: x(from), x2: x(to), y1: y, y2: y }));
  if (!mini) for (let v = from; v <= to; v++) node.append(svg("line", { class: versions[v]!.endsWith(".0.0") ? "tick major" : "tick", x1: x(v), x2: x(v), y1: y - 4, y2: y + 4 }));
  const text = (v: number, dy: number, value: string, cls: string) => {
    const t = svg("text", { x: x(v), y: dy, class: cls, "text-anchor": x(v) < 30 ? "start" : x(v) > width - 30 ? "end" : "middle" });
    if (x(v) < 30) t.setAttribute("x", "2"); else if (x(v) > width - 30) t.setAttribute("x", String(width - 2));
    t.textContent = value;
    return t;
  };
  if (!mini) {
    // The ends are always named; the stops, where there is room. What needs work is named first.
    const taken: number[] = [];
    node.append(text(from, y + 49, `${versions[from]} now`, "end"), ...(to === from ? [] : [text(to, y + 49, `${versions[to]} target`, "end")]));
    for (const s of [...stops].sort((a, b) => GROUPS.indexOf(worst(a.advice)) - GROUPS.indexOf(worst(b.advice)) || b.advice.length - a.advice.length)) {
      if (s.version === to || (s.version !== chosen && taken.some((t) => Math.abs(t - x(s.version)) < 52))) continue;
      taken.push(x(s.version));
      node.append(text(s.version, y + 32, versions[s.version]!, s.version === chosen ? "end" : "stop-name"));
    }
  }
  for (const s of stops) {
    const g = worst(s.advice);
    const cx = x(s.version);
    const c = svg("g", { class: `dot ${g}${chosen === undefined || chosen === s.version ? "" : " dim"}` }, svg("circle", { class: "ring", cx, cy: y, r }));
    if (g === "careful") c.append(svg("path", { class: "half", d: `M${cx - r} ${y}A${r} ${r} 0 0 0 ${cx + r} ${y}Z` }));
    if (!mini) {
      const todo = s.advice.filter((a) => a.group === "edit" || a.group === "careful");
      const n = new Set(todo.map((a) => a.path)).size;
      if (n) { const t = text(s.version, y - 18, String(n), "count"); c.append(t); }
      c.append(svg("circle", { class: "hit", cx, cy: y, r: 16 }));
      c.setAttribute("role", "button");
      c.setAttribute("data-version", String(s.version));
      c.setAttribute("tabindex", "0");
      c.setAttribute("aria-pressed", String(chosen === s.version));
      c.setAttribute("aria-label", `${versions[s.version]}: ${GROUPS.filter((k) => countOf(s.advice, k)).map((k) => `${countOf(s.advice, k)} ${GROUP[k].title.toLowerCase()}`).join(", ")}`);
      const title = svg("title");
      title.textContent = c.getAttribute("aria-label")!;
      c.append(title);
      c.addEventListener("click", () => choose!(s.version));
      c.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") { e.preventDefault(); choose!(s.version); } });
    }
    node.append(c);
  }
  return node;
}

function source(a: Advice, versions: string[]): HTMLElement {
  const href = a.source === "guide" ? `https://registry.terraform.io/providers/hashicorp/azurerm/latest/docs/guides/${versions[a.version]!.split(".")[0]}.0-upgrade-guide` : a.issue ? `${REPO}/issues/${a.issue}` : "";
  const text = a.source === "guide" ? "upgrade guide" : a.source === "changelog" ? `changelog${a.issue ? ` #${a.issue}` : ""}` : "docs only";
  return el("span", {}, el("b", {}, versions[a.version]!), " ", href ? el("a", { href }, text) : el("small", {}, text));
}
function what(a: Advice): (Node | string)[] {
  const parent = parentOf(a.path);
  const name = (u: string) => (parent && u.startsWith(parent) ? u.slice(parent.length) : u);
  if (a.use.length) {
    const lead = a.source === "docs" ? "It looks like it is now" : a.renamed ? "Renamed to" : a.use[0]!.startsWith("azurerm_") ? "Moved to" : "Use";
    return [`${lead} `, ...a.use.flatMap((u, i) => [...(i ? [" or "] : []), u.startsWith("azurerm_") ? el("code", { className: "now" }, link(u.slice(8))) : el("code", { className: "now" }, ...breaks(name(u)))]), ...(a.source === "docs" || short(a) ? [] : [el("br"), ...prose(sentence(a.text))])];
  }
  const step = a.to && a.group !== "new" ? [el("span", { className: "step" }, ...(a.from ? [key(a.from), EFFECT[a.from], " → "] : []), key(a.to), EFFECT[a.to])] : [];
  return [...step, ...prose(sentence(a.text))];
}
/** What changes, grouped by what to do about it. */
export function changes(advice: Advice[], versions: string[], limit = 8): HTMLElement[] {
  return GROUPS.filter((g) => advice.some((a) => a.group === g)).map((g) => {
    const mine = advice.filter((a) => a.group === g);
    const paths = [...new Set(mine.map((a) => a.path))];
    const head = el("header", {}, mark(g), el("h3", {}, GROUP[g].title), el("b", {}, String(paths.length)), el("small", {}, GROUP[g].hint));
    if (g === "new") return el("section", { className: "changes" }, head, el("p", { className: "fresh" }, ...mine.flatMap((a, i) => [...(i ? [", "] : []), el("code", {}, ...breaks(a.path)), el("small", {}, ` ${versions[a.version]}`)])));
    const row = (path: string) => {
      const same = mine.filter((a) => a.path === path);
      const parent = parentOf(path);
      return el("li", {}, el("div", { className: "prop" }, ...(path ? [el("code", {}, el("span", { className: "blocks" }, ...breaks(parent)), el("span", { className: same[0]!.use.length ? "was" : "" }, ...breaks(path.slice(parent.length))))] : ["The whole resource"])),
        el("div", { className: "why" }, ...same.map((a) => el("p", {}, ...what(a)))), el("div", { className: "src" }, ...same.map((a) => source(a, versions))));
    };
    const list = el("ul", {}, ...paths.slice(0, limit).map(row));
    const out = el("section", { className: "changes" }, head, list);
    if (paths.length > limit) {
      const more = el("button", { type: "button", className: "quiet" }, `Show ${paths.length - limit} more`);
      more.onclick = () => { list.append(...paths.slice(limit).map(row)); more.remove(); };
      out.append(more);
    }
    return out;
  });
}

/** The changelog of the resource, folded: for the curious, and for what the advice leaves out. */
export function changelog(lines: ResourceData[4], versions: string[]): HTMLElement[] {
  if (!lines.length) return [];
  return [el("details", { className: "log" }, el("summary", {}, `Changelog: ${lines.length} ${lines.length === 1 ? "line" : "lines"} about this resource`), el("ul", {}, ...lines.map(([v, text, issue]) =>
    el("li", {}, el("b", {}, versions[v]!), el("span", {}, ...prose(sentence(text)), ...(issue ? [" ", el("a", { href: `${REPO}/issues/${issue}` }, `#${issue}`)] : []))))))];
}

export function codeView(lines: CodeLine[], versions: string[]): HTMLElement {
  const body = el("div", { className: "marked" });
  for (const line of lines) {
    const row = el("div", { className: `line ${line.state}${line.notes.length ? ` ${line.notes[0]!.group}` : ""}` },
      el("span", { className: "sign" }, line.state === "old" ? "−" : line.state === "new" ? "+" : ""), el("code", {}, line.text || " "));
    if (line.notes.length) row.append(el("div", { className: "notes" }, ...line.notes.map((a) => el("p", {}, el("b", {}, a.whenMissing === "required" ? `Add ${a.path}` : a.whenMissing === "default" ? `You do not set ${a.path}` : GROUP[a.group].title), el("br"), ...prose(sentence(a.use.length && short(a) ? `${a.renamed ? "Renamed to" : "Removed: use"} ${a.use.map((u) => `\`${parentOf(a.path) && u.startsWith(parentOf(a.path)) ? u.slice(parentOf(a.path).length) : u}\``).join(" or ")}` : a.text), a.use), " ", source(a, versions)))));
    body.append(row);
  }
  return body;
}

/** The view buttons. The choice is remembered for every page of the explorer. */
export function viewPicker(current: View, choose: (v: View) => void): HTMLElement {
  const group = el("div", { className: "views" });
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "View");
  for (const v of Object.keys(VIEWS) as View[]) {
    const b = el("button", { type: "button" }, VIEWS[v]);
    b.setAttribute("aria-pressed", String(v === current));
    b.onclick = () => { for (const other of group.children) other.setAttribute("aria-pressed", String(other === b)); try { localStorage.setItem("azurerm-view", v); } catch { /* only for this page */ } keep({ view: v }); choose(v); };
    group.append(b);
  }
  return group;
}
/** Saved choices and shared links may still name a view that is now part of Changes. */
export function savedView(): View {
  let v: string | null = readAddress(location.hash).get("view");
  try { v ??= localStorage.getItem("azurerm-view"); } catch { /* use the default */ }
  if (v !== "code") return "changes";
  // A remembered view also goes in the address, or a shared link would open the other one.
  keep({ view: v });
  return v;
}
/** Code is shared between pages of this tab only, and never leaves the browser. */
export const savedCode = () => { try { return sessionStorage.getItem("azurerm-code") ?? ""; } catch { return ""; } };
export const saveCode = (code: string) => { try { sessionStorage.setItem("azurerm-code", code); } catch { /* only for this page */ } };

/** The two versions, as a boarding pass. They are kept in the address so a comparison can be shared. */
export function rangePicker(versions: string[], changed: () => void, passenger = "azurerm") {
  const last = versions.length - 1;
  const params = readAddress(location.hash);
  const pick = (name: string, other: number) => { const i = versions.indexOf(params.get(name) ?? ""); return i < 0 ? other : i; };
  const menu = (id: string) => el("select", { id }, ...versions.toReversed().map((v) => el("option", { value: String(versions.indexOf(v)) }, v)));
  const [a, b] = [menu("from"), menu("to")];
  const distance = el("b");
  const unit = el("span");
  const major = Number(versions[last]!.split(".")[0]);
  const range = { from: 0, to: 0, set, element: el("section", { className: "ticket" },
    el("header", {}, el("b", {}, "Boarding pass"), el("span", {}, passenger)),
    el("div", { className: "leg" }, el("div", {}, el("label", { htmlFor: "from" }, "From"), a), el("div", { className: "way" }), el("div", {}, el("label", { htmlFor: "to" }, "To"), b)),
    el("p", { className: "stub" }, distance, unit)) };
  function set(x: number, y: number, silent = false): void {
    [range.from, range.to] = x < y ? [x, y] : [y, x];
    a.value = String(range.from);
    b.value = String(range.to);
    distance.textContent = String(range.to - range.from);
    unit.textContent = range.to - range.from === 1 ? "release away" : "releases away";
    if (silent) return;
    keep({ from: versions[range.from], to: versions[range.to], release: undefined });
    changed();
  }
  // Another comparison pasted over this one: only the part after # changes, so the browser does not load it.
  addEventListener("hashchange", () => { if (!isOurs() && ["from", "to", "view", "id"].some((name) => readAddress(location.hash).has(name))) location.reload(); });
  a.onchange = b.onchange = () => set(Number(a.value), Number(b.value));
  set(pick("from", versions.findLastIndex((v) => Number(v.split(".")[0]) < major)), pick("to", last), true);
  return range;
}
