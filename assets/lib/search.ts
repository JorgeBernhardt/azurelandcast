/** Finds azurerm resources by name, by what people call them, by Azure type or by a pasted ID. */
export type Entry = [slug: string, azureType: string, removed: string];
const SHORT: Record<string, string> = {
  aks: "kubernetes_cluster", acr: "container_registry", aci: "container_group", apim: "api_management", kv: "key_vault", law: "log_analytics_workspace",
  nsg: "network_security_group", pip: "public_ip", rg: "resource_group", uami: "user_assigned_identity", vm: "virtual_machine", vmss: "virtual_machine_scale_set",
  vnet: "virtual_network", udr: "route_table", nic: "network_interface", appgw: "application_gateway", cosmos: "cosmosdb",
};

/** What people look for when the name in azurerm is another one, best answer first. */
export const KNOWN_AS: Record<string, string[]> = {
  "load balancer": ["lb"], "aca": ["container_app", "container_app_environment"], "rbac": ["role_assignment", "role_definition"],
  "waf": ["web_application_firewall_policy", "cdn_frontdoor_firewall_policy"], "openai": ["cognitive_account", "cognitive_deployment"], "azure openai": ["cognitive_account", "cognitive_deployment"],
  "entra": ["active_directory_domain_service", "aadb2c_directory"],
  "sql": ["mssql_server", "mssql_database", "mssql_managed_instance"], "sql server": ["mssql_server", "mssql_database", "mssql_managed_instance"], "sql database": ["mssql_database"],
  "identity": ["user_assigned_identity"], "managed identity": ["user_assigned_identity"],
  "vm": ["linux_virtual_machine", "windows_virtual_machine"], "virtual machine": ["linux_virtual_machine", "windows_virtual_machine"],
  "vmss": ["linux_virtual_machine_scale_set", "windows_virtual_machine_scale_set", "orchestrated_virtual_machine_scale_set"],
  "web app": ["linux_web_app", "windows_web_app"], "app service": ["linux_web_app", "windows_web_app", "service_plan"], "function app": ["linux_function_app", "windows_function_app", "function_app_flex_consumption"],
  "front door": ["cdn_frontdoor_profile"], "afd": ["cdn_frontdoor_profile"], "app insights": ["application_insights"],
  "disk": ["managed_disk"], "diagnostics": ["monitor_diagnostic_setting"], "dcr": ["monitor_data_collection_rule"], "asg": ["application_security_group"],
};
/** The names for a search, also while it is being typed. */
function knownAs(query: string): string[] {
  const near = Object.keys(KNOWN_AS).filter((k) => k === query || (query.length > 3 && k.startsWith(query)));
  return [...new Set(near.sort((a, b) => a.length - b.length).flatMap((k) => KNOWN_AS[k]!))];
}
/** A word matches where a part of the name starts ("keyvault", "front") or ends ("sql" in mssql), never in the middle of one. */
function matches(parts: string[], word: string): boolean {
  return parts.some((p, i) => p.endsWith(word) || parts.slice(i).join("").startsWith(word));
}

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
  if (!words.length) return [];
  const whole = words.join("_");
  const joined = whole.replaceAll("_", "");
  // Someone who writes the name as azurerm does wants that one.
  const known = raw.includes("_") ? [] : knownAs(query.replace(/[\s-]+/g, " "));
  const family = familyOf(entries);
  const size = (e: Entry) => family.get(e[1].toLowerCase()) ?? 0;
  const rank = ([slug]: Entry) => {
    if (known.includes(slug)) return known.indexOf(slug) - known.length;
    const name = slug.replaceAll("_", "");
    return name === joined ? 0 : name.startsWith(joined) ? 1 : name.includes(joined) ? 2 : 3;
  };
  const found = ([slug]: Entry) => {
    if (known.includes(slug)) return true;
    const parts = slug.split("_");
    return words.every((w) => matches(parts, w.replaceAll("_", ""))) || matches(parts, joined);
  };
  return entries.filter(found).sort((a, b) => rank(a) - rank(b) || Number(!!a[2]) - Number(!!b[2]) || size(b) - size(a) || shortest(a, b));
}
