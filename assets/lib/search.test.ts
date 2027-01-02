import { expect, it } from "vitest";
import { search, type Entry } from "./search";

const KV = "Microsoft.KeyVault/vaults";
const LIST: Entry[] = [["key_vault_secret", "", ""], ["key_vault", KV, ""], ["kubernetes_cluster_node_pool", "", ""], ["kubernetes_cluster", "Microsoft.ContainerService/managedClusters", ""], ["app_service", "", "5.0.0"], ["app_service_plan_new", "", ""], ["key_vault_access_policy", KV, ""]];
const names = (text: string) => search(LIST, text, () => KV).map(([n]) => n);

it("puts the exact resource first", () => {
  expect(names("azurerm_key_vault")[0]).toBe("key_vault");
  expect(names("Key Vault")[0]).toBe("key_vault");
  expect(names("vault secret")).toEqual(["key_vault_secret"]);
});
it("knows what people call them", () => expect(names("aks")[0]).toBe("kubernetes_cluster"));
it("finds by Azure type and by ID", () => {
  expect(names("microsoft.keyvault/vaults")).toEqual(["key_vault", "key_vault_access_policy"]);
  expect(names("/subscriptions/x")).toEqual(["key_vault", "key_vault_access_policy"]);
});
it("puts a resource before its parts", () => {
  const S = "Microsoft.Storage/storageAccounts";
  const list: Entry[] = [["storage_blob", "", ""], ["storage_queue", `${S}/queueServices/queues`, ""], ["storage_account", S, ""]];
  expect(search(list, "storage", () => "")[0]![0]).toBe("storage_account");
});
it("finds what azurerm calls by another name", () => {
  const list: Entry[] = [["application_load_balancer", "", ""], ["lb", "", ""], ["data_factory_linked_service_sql_server", "", ""], ["mssql_server", "", ""], ["iotcentral_application", "", ""], ["web_app_active_slot", "", ""], ["linux_web_app", "", ""], ["app_service", "", "5.0.0"]];
  const first = (text: string) => search(list, text, () => "")[0]?.[0];
  expect(first("load balancer")).toBe("lb");
  expect(first("load bal")).toBe("lb");
  expect(first("sql server")).toBe("mssql_server");
  expect(first("web app")).toBe("linux_web_app");
  expect(first("app service")).toBe("linux_web_app");
  expect(first("azurerm_app_service")).toBe("app_service");
  expect(first("entra")).toBeUndefined();
});
it("does not need the spaces", () => {
  expect(names("keyvault")[0]).toBe("key_vault");
  const list: Entry[] = [["stream_analytics_output_eventhub", "", ""], ["eventhub_namespace", "", ""], ["eventhub", "", ""]];
  for (const text of ["event hub", "event hu", "eventhub"]) expect(search(list, text, () => "")[0]![0]).toBe("eventhub");
});
it("finds nothing in an empty search", () => expect(names("  ")).toEqual([]));
