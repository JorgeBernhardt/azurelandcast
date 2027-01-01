import types from "./types.json" with { type: "json" };

export type Kind = "subscription" | "resourceGroup" | "managementGroup" | "resource";
export interface Segment { label: string; value: string }
export interface ParsedId {
  kind: Kind;
  id: string;
  type: string;
  name: string;
  subscriptionId?: string;
  resourceGroup?: string;
  parentId?: string;
  segments: Segment[];
  terraformTypes: string[];
  warnings: string[];
}
export interface ImportItem { resource: ParsedId; terraformType: string }
export interface CodeFile { name: string; code: string }

const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const KNOWN = new Map(
  Object.entries(types as Record<string, string[]>).map(([arm, tf]) => [arm.toLowerCase(), { arm, tf }]),
);
const same = (a: string | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();

/** Splits the input into lines and strips quotes and commas from pasted JSON. */
export function splitInput(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^["']|["'],?$|,$/g, "").trim())
    .filter((l) => l && !/^[[\]{}]+$/.test(l));
}

/** Extracts the ARM path from an ID, a portal URL or an API URL. */
function toPath(input: string): { path: string; portal: boolean } {
  if (!/^https?:\/\//i.test(input)) return { path: input.split("?")[0]!, portal: false };
  let url: string;
  try { url = decodeURIComponent(input); } catch { url = input; }
  const portal = /#.*?\/resource(\/(?:subscriptions|providers)\/.*)$/i.exec(url);
  if (portal) return { path: portal[1]!.split("?")[0]!, portal: true };
  const api = /^https?:\/\/management\.[^/]+(\/[^?#]*)/i.exec(url);
  if (api) return { path: api[1]!, portal: false };
  throw new Error("This URL has no resource ID. Use one from the Azure portal or management.azure.com.");
}

export function parseResourceId(input: string): ParsedId {
  const { path, portal } = toPath(input.trim());
  if (!path.startsWith("/")) throw new Error("A resource ID starts with “/subscriptions/” or “/providers/”.");
  const parts = path.replace(/\/$/, "").slice(1).split("/");
  if (parts.some((p) => !p)) throw new Error("There is an empty segment: check for an extra “/” or a missing name.");

  const out: string[] = [];
  const segments: Segment[] = [];
  const warnings: string[] = [];
  let subscriptionId: string | undefined;
  let resourceGroup: string | undefined;
  let parentId: string | undefined;
  let kind: Kind | undefined;
  let type = "";
  let name = "";
  let i = 0;
  const current = () => (out.length ? "/" + out.join("/") : undefined);

  if (same(parts[0], "subscriptions")) {
    if (!parts[1]) throw new Error("The subscription ID is missing after “subscriptions”.");
    subscriptionId = name = parts[1];
    if (!GUID.test(subscriptionId)) warnings.push("The subscription ID is not a GUID.");
    out.push("subscriptions", subscriptionId);
    segments.push({ label: "Subscription", value: subscriptionId });
    kind = "subscription";
    type = "Microsoft.Resources/subscriptions";
    i = 2;
    if (same(parts[2], "resourceGroups")) {
      if (!parts[3]) throw new Error("The resource group name is missing after “resourceGroups”.");
      parentId = current();
      resourceGroup = name = parts[3];
      out.push("resourceGroups", resourceGroup);
      segments.push({ label: "Resource group", value: resourceGroup });
      kind = "resourceGroup";
      type = "Microsoft.Resources/resourceGroups";
      i = 4;
    }
  }

  while (i < parts.length) {
    if (!same(parts[i], "providers")) {
      if (portal && kind) { i = parts.length; break; } // portal blade, e.g. /overview
      throw new Error(`Expected “providers” but found “${parts[i]}”.`);
    }
    const namespace = parts[i + 1];
    if (!namespace) throw new Error("The resource provider is missing after “providers”, for example “Microsoft.Network”.");
    i += 2;
    const scope = current();
    const pairs: [string, string][] = [];
    while (i < parts.length && !same(parts[i], "providers")) {
      const value = parts[i + 1];
      if (!value) {
        if (portal && pairs.length) { i = parts.length; break; }
        throw new Error(`The resource name is missing after “${parts[i]}”.`);
      }
      pairs.push([parts[i]!, value]);
      i += 2;
    }
    if (!pairs.length) throw new Error(`The resource type is missing after “${namespace}”.`);

    // Fix the casing of known types, one level at a time.
    let ns = namespace;
    pairs.forEach((pair, depth) => {
      const key = [namespace, ...pairs.slice(0, depth + 1).map((p) => p[0])].join("/").toLowerCase();
      const canonical = KNOWN.get(key)?.arm.split("/");
      if (canonical) { ns = canonical[0]!; pair[0] = canonical[depth + 1]!; }
    });
    segments.push({ label: "Provider", value: ns });
    pairs.forEach(([t, v]) => segments.push({ label: t, value: v }));
    parentId = pairs.length > 1
      ? `${scope ?? ""}/providers/${ns}/${pairs.slice(0, -1).flat().join("/")}`
      : scope;
    out.push("providers", ns, ...pairs.flat());
    type = [ns, ...pairs.map((p) => p[0])].join("/");
    name = pairs[pairs.length - 1]![1];
    kind = same(type, "Microsoft.Management/managementGroups") ? "managementGroup" : "resource";
  }
  if (!kind) throw new Error("The resource ID is incomplete.");

  const id = current()!;
  const original = "/" + parts.slice(0, out.length).join("/");
  if (id !== original) warnings.push("Casing fixed in this ID: azurerm imports are case-sensitive.");
  return {
    kind, id, type, name, subscriptionId, resourceGroup, parentId, segments, warnings,
    terraformTypes: KNOWN.get(type.toLowerCase())?.tf ?? [],
  };
}

export function buildResourceId(f: { subscriptionId: string; resourceGroup: string; type: string; name: string }): string {
  const [ns, ...levels] = f.type.split("/").map((s) => s.trim()).filter(Boolean);
  const names = f.name.split("/").map((s) => s.trim()).filter(Boolean);
  let id = "";
  if (f.subscriptionId) id += `/subscriptions/${f.subscriptionId}`;
  if (f.resourceGroup) {
    if (!f.subscriptionId) throw new Error("A resource group needs a subscription.");
    id += `/resourceGroups/${f.resourceGroup}`;
  }
  if (ns) {
    if (!levels.length) throw new Error("Enter the full type, for example “Microsoft.Network/virtualNetworks”.");
    if (levels.length !== names.length)
      throw new Error(`The number of names (${names.length}) must match the type levels (${levels.length}). Separate names with “/”.`);
    id += `/providers/${ns}/` + levels.map((l, i) => `${l}/${names[i]}`).join("/");
  } else if (names.length) throw new Error("The resource type is missing.");
  return parseResourceId(id).id;
}

export const hcl = (s: string) =>
  `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$\{/g, "$$${").replace(/%\{/g, "%%{")}"`;
export const label = (name: string) => {
  const s = name.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "this";
  return /^[0-9]/.test(s) ? `r_${s}` : s;
};

function importId(item: ImportItem): string {
  const r = item.resource;
  // azurerm uses “scope|name” instead of the ARM ID for diagnostic settings.
  return item.terraformType === "azurerm_monitor_diagnostic_setting" ? `${r.parentId}|${r.name}` : r.id;
}

export function terraformFiles(items: ImportItem[], tfvars: boolean): CodeFile[] {
  const used = new Set<string>();
  const usedKeys = new Set<string>();
  const unique = (set: Set<string>, prefix: string, base: string) => {
    let n = base;
    for (let i = 2; set.has(prefix + n); i++) n = `${base}_${i}`;
    set.add(prefix + n);
    return n;
  };
  const rows = items.map((item) => ({
    id: importId(item),
    to: `${item.terraformType}.${unique(used, item.terraformType + ".", label(item.resource.name))}`,
    key: unique(usedKeys, "", label(item.resource.name)),
  }));
  if (!rows.length) return [];
  const block = (to: string, id: string) => `import {\n  to = ${to}\n  id = ${id}\n}`;
  if (!tfvars) return [{ name: "imports.tf", code: rows.map((r) => block(r.to, hcl(r.id))).join("\n\n") }];
  const width = Math.max(...rows.map((r) => r.key.length));
  return [
    { name: "imports.tf", code: rows.map((r) => block(r.to, `var.import_ids["${r.key}"]`)).join("\n\n") },
    { name: "variables.tf", code: 'variable "import_ids" {\n  description = "Resource IDs of the resources to import."\n  type        = map(string)\n}' },
    { name: "terraform.tfvars", code: `import_ids = {\n${rows.map((r) => `  ${r.key.padEnd(width)} = ${hcl(r.id)}`).join("\n")}\n}` },
  ];
}

const sh = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
const ps = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function cliCommand(r: ParsedId): string {
  switch (r.kind) {
    case "subscription": return `az account show --subscription ${sh(r.name)}`;
    case "resourceGroup": return `az group show --name ${sh(r.name)} --subscription ${sh(r.subscriptionId!)}`;
    case "managementGroup": return `az account management-group show --name ${sh(r.name)}`;
    case "resource": return `az resource show --ids ${sh(r.id)}`;
  }
}
export function powershellCommand(r: ParsedId): string {
  switch (r.kind) {
    case "subscription": return `Get-AzSubscription -SubscriptionId ${ps(r.name)}`;
    case "resourceGroup": return `Get-AzResourceGroup -Id ${ps(r.id)}`;
    case "managementGroup": return `Get-AzManagementGroup -GroupName ${ps(r.name)}`;
    case "resource": return `Get-AzResource -ResourceId ${ps(r.id)}`;
  }
}
