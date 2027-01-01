/** Reads a Terraform state. Secret values are dropped while reading: nothing after this file can show them. */
import { samePath, type Advice } from "../azurerm-changes/advice";
import type { CodeFile } from "../resource-id-explorer/logic";
import { parseResourceId } from "../resource-id-explorer/logic";

/** A value of the state, with the path the provider docs use: blocks have no index. */
export interface Value { path: string; text: string; secret: boolean }
export interface Item {
  address: string;
  /** The address without the key of `count` or `for_each`. */
  block: string;
  type: string;
  /** Its page on this site, without `azurerm_`. Empty for other providers. */
  slug: string;
  data: boolean;
  /** Its name in Azure, or in Terraform when it has none. */
  name: string;
  id: string;
  group: string;
  /** How many of its parents in Azure are also in this state. */
  depth: number;
  values: Value[];
  /** Addresses in this state. `needs` has the ones it reaches through others too, as Terraform records them. */
  needs: string[];
  neededBy: string[];
  tainted: boolean;
  deposed: boolean;
}
export interface State { terraform: string; serial: number; items: Item[]; outputs: string[]; subscriptions: number }
/** What each resource replaces when it changes, and whether the docs say how to import it. */
export type Rules = [slug: string, importable: 0 | 1, replace: string[], conditional: string[]][];

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Dict = { [key: string]: Json };
const isDict = (v: Json | undefined): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : []);
const str = (v: Json | undefined): string => (typeof v === "string" ? v : "");

const SECRET_NAME = /(password|passwd|secret|token|connection_strings?|access_key|private_key(_\w+)?|client_key|sas|kube_config_raw|kube_admin_config_raw|custom_data|user_data|instrumentation_key|publishing_profile|bcrypt_hash|_key)$/;
const NOT_SECRET = /(public_key|partition_key|sort_key|routing_key)$/;
const SECRET_VALUE = /-----BEGIN [A-Z ]*PRIVATE KEY|(?:AccountKey|SharedAccessKey|Password|Pwd)=|[?&]sig=/i;
/** Maps where people put secrets under any name. */
const SECRET_MAP = /(^|\.)(app_settings|secure_environment_variables|protected_settings|sensitive_body)$/;
const SECRET_OF: Record<string, string> = { azurerm_key_vault_secret: "value", random_password: "result" };

/** Role assignments and the like: the name in Azure says nothing. */
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The marks Terraform keeps: a list of steps for each sensitive value. */
function marked(marks: Json | undefined): string[] {
  return list(marks).map((steps) => list(steps).flatMap((s) => (isDict(s) && s.type === "get_attr" ? [str(s.value)] : [])).join(".")).filter(Boolean);
}
function flatten(type: string, attributes: Dict, sensitive: string[]): Value[] {
  const out = new Map<string, Value>();
  const add = (path: string, text: string, secret: boolean) => {
    const before = out.get(path);
    if (!before) out.set(path, { path, text: secret ? "" : text, secret });
    else if (secret || before.secret) out.set(path, { path, text: "", secret: true });
    else if (!before.text.split(", ").includes(text)) before.text += `, ${text}`;
  };
  const hidden = (path: string, text: string) => {
    const name = path.split(".").at(-1)!;
    return sensitive.some((s) => path === s || path.startsWith(`${s}.`)) || SECRET_OF[type] === path || (SECRET_NAME.test(name) && !NOT_SECRET.test(name)) || SECRET_VALUE.test(text);
  };
  const walk = (path: string, value: Json) => {
    if (value === null || value === "") return;
    if (Array.isArray(value)) { for (const v of value) if (isDict(v)) { add(path, "block", false); for (const [k, w] of Object.entries(v)) walk(`${path}.${k}`, w); } else walk(path, v); return; }
    if (isDict(value)) {
      const entries = Object.entries(value).filter(([, v]) => v !== null && v !== "");
      if (!entries.length) return;
      // A map: its keys are not properties of the resource.
      add(path, `${entries.length} ${entries.length === 1 ? "entry" : "entries"}`, SECRET_MAP.test(path) || entries.some(([k, v]) => hidden(`${path}.${k}`, typeof v === "string" ? v : "")));
      return;
    }
    add(path, String(value), typeof value === "string" ? hidden(path, value) : sensitive.includes(path));
  };
  for (const [k, v] of Object.entries(attributes)) walk(k, v);
  return [...out.values()];
}

/** PowerShell saves what a command prints as UTF-16, so the file says how to read it. */
export function decode(bytes: Uint8Array): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

export function readState(text: string): State {
  let raw: Json;
  // The message of the browser can repeat a piece of the text, so it is not shown.
  try { raw = JSON.parse(text.replace(/^\uFEFF/, "").trim()) as Json; } catch { throw new Error("This is not a complete JSON file. Use the output of “terraform state pull”."); }
  if (!isDict(raw)) throw new Error("This is not a Terraform state.");
  if ("format_version" in raw) throw new Error("This is the output of “terraform show -json”. Use “terraform state pull” instead.");
  if (raw.version !== 4) throw new Error(raw.version === undefined ? "This is not a Terraform state." : "This state has an old format. Terraform 0.12 or later writes the one this tool reads.");

  const items: Item[] = [];
  const wants: string[][] = [];
  const places: string[] = [];
  for (const r of list(raw.resources)) {
    if (!isDict(r)) continue;
    const type = str(r.type);
    const data = r.mode === "data";
    const block = [str(r.module), data ? "data" : "", type, str(r.name)].filter(Boolean).join(".");
    const seen = new Map<string, Item>();
    for (const i of list(r.instances)) {
      if (!isDict(i)) continue;
      const key = i.index_key === undefined || i.index_key === null ? "" : `[${JSON.stringify(i.index_key)}]`;
      // An old copy that Terraform still has to delete sits next to the current one.
      const twin = seen.get(key);
      if (twin) { twin.deposed = true; continue; }
      const attributes = isDict(i.attributes) ? i.attributes : {};
      const id = str(attributes.id);
      const arm = [id, str(attributes.resource_manager_id)].find((v) => /^\/(subscriptions|providers)\//i.test(v)) ?? "";
      const vault = str(attributes.key_vault_id);
      const name = str(attributes.name);
      const item: Item = {
        address: block + key, block, type, slug: !data && type.startsWith("azurerm_") ? type.slice(8) : "", data, name: name && !GUID.test(name) ? name : str(r.name), id, group: "", depth: 0,
        values: flatten(type, attributes, marked(i.sensitive_attributes)), needs: [], neededBy: [], tainted: i.status === "tainted", deposed: i.deposed !== undefined,
      };
      seen.set(key, item);
      items.push(item);
      wants.push(list(i.dependencies).map(str));
      places.push((arm.split("|")[0] || (vault && `${vault}/secrets/${item.name}`)).toLowerCase().replace(/\/$/, ""));
    }
  }

  const byBlock = new Map<string, Item[]>();
  for (const item of items) byBlock.set(item.block, [...(byBlock.get(item.block) ?? []), item]);
  const subscriptions = new Set<string>();
  items.forEach((item, i) => {
    item.needs = [...new Set(wants[i]!.flatMap((w) => (byBlock.get(w) ?? []).map((n) => n.address)))].filter((a) => a !== item.address);
    const place = places[i]!;
    const original = item.values.find((v) => v.path === "id" && !v.secret)?.text ?? "";
    for (const source of [original, item.values.find((v) => v.path === "key_vault_id")?.text ?? "", place]) {
      try { const p = parseResourceId(source.split("|")[0]!); item.group ||= p.resourceGroup ?? ""; if (p.subscriptionId) subscriptions.add(p.subscriptionId.toLowerCase()); } catch { /* not an Azure ID */ }
    }
    if (!item.data && place) item.depth = new Set(places.filter((p, k) => p && !items[k]!.data && place.startsWith(`${p}/`))).size;
  });
  const byAddress = new Map(items.map((i) => [i.address, i]));
  for (const item of items) for (const n of item.needs) byAddress.get(n)!.neededBy.push(item.address);

  // Group by resource group, and inside it put each resource under its parent.
  const at = new Map(items.map((item, i) => [item, places[i]!]));
  const rank = (i: Item) => (i.data ? 2 : i.group ? 0 : 1);
  items.sort((a, b) => rank(a) - rank(b) || a.group.toLowerCase().localeCompare(b.group.toLowerCase()) || at.get(a)!.localeCompare(at.get(b)!) || a.address.localeCompare(b.address));
  const outputs = isDict(raw.outputs) ? Object.entries(raw.outputs).filter(([, o]) => isDict(o) && (o.sensitive === true || (typeof o.value === "string" && SECRET_VALUE.test(o.value)))).map(([name]) => name) : [];
  return { terraform: str(raw.terraform_version), serial: Number(raw.serial) || 0, items, outputs, subscriptions: subscriptions.size };
}

export const secretsOf = (item: Item) => item.values.filter((v) => v.secret).map((v) => v.path);
/** The docs only give the last blocks of a long path. */
export const valueOf = (item: Item, path: string) => item.values.find((v) => v.path === path) ?? (path.includes(".") ? item.values.find((v) => v.path.includes(".") && samePath(v.path, path)) : undefined);

/** The values this resource has today that recreate it when they change. */
export function replacing(item: Item, rules: Rules[number] | undefined): { always: Value[]; sometimes: Value[] } {
  const have = (names: string[] = []) => names.flatMap((n) => { const v = valueOf(item, n); return v && v.text !== "block" ? [v] : []; });
  return { always: have(rules?.[2]), sometimes: have(rules?.[3]) };
}

/** Only the advice that touches a value of this resource. What already has a good value needs nothing. */
export function affects(item: Item, advice: Advice[]): Advice[] {
  return advice.filter((a) => {
    if (a.group === "new") return false;
    if (a.path === "" || a.whenMissing === "required") return true;
    const value = valueOf(item, a.path);
    if (!value) return false;
    const after = /(no longer accepts|now defaults to)(.*)$/i.exec(a.text);
    const named = after ? [...after[2]!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!) : [];
    if (value.secret || !named.length) return true;
    const same = value.text.split(", ").some((v) => named.includes(v));
    return /accepts/i.test(after![1]!) ? same : !same;
  });
}

/** What Terraform destroys with this resource, in order: nothing goes before the ones that need it. */
export function goesWith(state: State, item: Item): Item[] {
  const byAddress = new Map(state.items.map((i) => [i.address, i]));
  const seen = new Set<Item>([item]);
  const out: Item[] = [];
  const visit = (i: Item) => {
    for (const other of i.neededBy.map((a) => byAddress.get(a)!)) if (!seen.has(other)) { seen.add(other); visit(other); if (!other.data) out.push(other); }
  };
  visit(item);
  return out;
}
/** Inside it in Azure, but without a dependency: Terraform does not know that one goes with the other. */
export function unlinked(state: State, item: Item): Item[] {
  const own = item.id.toLowerCase();
  if (!own.startsWith("/")) return [];
  const known = new Set(goesWith(state, item));
  return state.items.filter((i) => !i.data && i !== item && i.id.toLowerCase().startsWith(`${own}/`) && !known.has(i));
}

const quote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
/** Takes a resource out of the state and leaves it in Azure. A `removed` block cannot name one instance. */
export function forget(item: Item): CodeFile {
  return item.address === item.block
    ? { name: "removed.tf", code: `removed {\n  from = ${item.block}\n\n  lifecycle {\n    destroy = false\n  }\n}` }
    : { name: "Terminal", code: `terraform state rm ${quote(item.address)}` };
}
