/** Finds azurerm resources by name, by what people call them, by Azure type or by a pasted ID. */
export type Entry = [slug: string, azureType: string, removed: string];
const SHORT: Record<string, string> = {
  aks: "kubernetes_cluster", acr: "container_registry", aci: "container_group", apim: "api_management", kv: "key_vault", law: "log_analytics_workspace",
  nsg: "network_security_group", pip: "public_ip", rg: "resource_group", uami: "user_assigned_identity", vm: "virtual_machine", vmss: "virtual_machine_scale_set",
  vnet: "virtual_network", udr: "route_table", nic: "network_interface", appgw: "application_gateway", cosmos: "cosmosdb",
};

/** How many resources live under each Azure type: a storage account matters more than one of its parts. */
const families = new WeakMap<Entry[], Map<string, number>>();
function familyOf(entries: Entry[]): Map<string, number> {
  let count = families.get(entries);
  if (count) return count;
  families.set(entries, (count = new Map()));
  for (const [, type] of entries) {
    const parts = type.toLowerCase().split("/");
    for (let n = 2; n <= parts.length; n++) { const key = parts.slice(0, n).join("/"); count.set(key, (count.get(key) ?? 0) + 1); }
  }
  return count;
}

export function search(entries: Entry[], text: string, typeOf: (id: string) => string): Entry[] {
  const raw = text.trim();
  if (!raw) return [];
  const shortest = (a: Entry, b: Entry) => Number(!!a[2]) - Number(!!b[2]) || a[0].length - b[0].length || a[0].localeCompare(b[0]);
  if (/^(\/|https?:)/i.test(raw)) {
    const type = typeOf(raw).toLowerCase();
    return type ? entries.filter((e) => e[1].toLowerCase() === type).sort(shortest) : [];
  }
  const query = raw.toLowerCase().replace(/^azurerm_/, "");
  if (query.includes("/") || query.startsWith("microsoft.")) return entries.filter((e) => e[1].toLowerCase().includes(query)).sort(shortest);
  const words = query.split(/[\s_-]+/).filter(Boolean).map((w) => SHORT[w] ?? w);
  const whole = words.join("_");
  const family = familyOf(entries);
  const size = (e: Entry) => family.get(e[1].toLowerCase()) ?? 0;
  const rank = ([slug]: Entry) => (slug === whole ? 0 : slug.startsWith(whole) ? 1 : slug.includes(whole) ? 2 : 3);
  return entries.filter(([slug]) => words.every((w) => slug.includes(w))).sort((a, b) => rank(a) - rank(b) || Number(!!a[2]) - Number(!!b[2]) || size(b) - size(a) || shortest(a, b));
}
