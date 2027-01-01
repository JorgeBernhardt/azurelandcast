import { describe, expect, it } from "vitest";
import type { Advice } from "../azurerm-changes/advice";
import { affects, decode, forget, goesWith, readState, replacing, secretsOf, unlinked, valueOf } from "./logic";
import { SAMPLE } from "./sample";

const state = readState(SAMPLE);
const get = (address: string) => state.items.find((i) => i.address === address)!;
const storage = get("module.storage.azurerm_storage_account.this");

describe("secrets", () => {
  it("never keeps a secret value", () => expect(JSON.stringify(state)).not.toContain("made-up-value"));
  it("says where they are", () => {
    expect(secretsOf(storage)).toEqual(["primary_access_key", "secondary_access_key", "primary_connection_string", "secondary_connection_string"]);
    expect(secretsOf(get("azurerm_linux_web_app.shop"))).toEqual(["app_settings"]);
    expect(secretsOf(get("azurerm_key_vault_secret.sql"))).toEqual(["value"]);
    expect(state.outputs).toEqual(["storage_connection"]);
  });
  const read = (type: string, attributes: object, sensitive: object[] = []) => readState(JSON.stringify({ version: 4, resources: [{ mode: "managed", type, name: "x", instances: [{ attributes, sensitive_attributes: sensitive }] }] })).items[0]!;
  it("follows the marks of Terraform inside blocks", () =>
    expect(secretsOf(read("x", { a: [{ plain: "hide me", b: "ok" }] }, [[{ type: "get_attr", value: "a" }, { type: "index", value: { value: 0, type: "number" } }, { type: "get_attr", value: "plain" }]]))).toEqual(["a.plain"]));
  it("finds them by their value too", () => expect(secretsOf(read("x", { note: "Server=a;Password=b", url: "https://a/b?sv=1&sig=abc", tags: { a: "AccountKey=x" } }))).toEqual(["note", "url", "tags"]));
  it("does not count what only sounds like one", () =>
    expect(secretsOf(read("x", { key_vault_secret_id: "a", secret_permissions: ["Get"], public_key: "b", shared_access_key_enabled: true, admin_password: "" }))).toEqual([]));
  it("does not repeat the text in an error", () => expect(() => readState('{"password":"hunter2')).toThrow(/^This is not a complete JSON file/));
});

it("rejects what is not a state", () => {
  expect(() => readState('{"format_version":"1.0"}')).toThrow("terraform state pull");
  expect(() => readState('{"version":3}')).toThrow("old format");
  expect(() => readState("[]")).toThrow("not a Terraform state");
});
it("reads the files of PowerShell", () => {
  const text = '{"version":4}';
  const bytes = new Uint8Array([0xff, 0xfe, ...[...text].flatMap((c) => [c.charCodeAt(0), 0])]);
  expect(readState(decode(bytes)).items).toEqual([]);
});
it("puts each resource under its parent in Azure", () => {
  const names = state.items.filter((i) => i.group === "rg-network-prod").map((i) => [i.name, i.depth]);
  expect(names).toEqual([["rg-network-prod", 0], ["nsg-app", 1], ["vnet-hub", 1], ["snet-app", 2], ["snet-data", 2]]);
  expect(get("azurerm_key_vault_secret.sql")).toMatchObject({ group: "rg-shop-prod", depth: 2 });
});
it("says what goes with a resource, and what Terraform does not know", () => {
  expect(goesWith(state, get("azurerm_virtual_network.hub")).map((i) => i.address)).toEqual(['azurerm_subnet.this["app"]', 'azurerm_subnet.this["data"]']);
  const order = goesWith(state, get("azurerm_resource_group.main"));
  for (const i of order) for (const n of i.needs) { const k = order.findIndex((o) => o.address === n); if (k >= 0) expect(k).toBeGreaterThan(order.indexOf(i)); }
  const loose = readState(JSON.stringify({ version: 4, resources: ["/subscriptions/a/resourceGroups/b", "/subscriptions/a/resourceGroups/b/providers/c/d/e"].map((id, i) => ({ type: "azurerm_x", name: `n${i}`, instances: [{ attributes: { id } }] })) }));
  expect(unlinked(loose, loose.items[0]!).map((i) => i.block)).toEqual(["azurerm_x.n1"]);
});
it("finds the values that recreate it", () => {
  const found = replacing(storage, ["storage_account", 1, ["name", "edge_zone", "account_tier"], ["account_kind"]]);
  expect(found.always.map((v) => `${v.path}=${v.text}`)).toEqual(["name=stshopprod", "account_tier=Standard"]);
  expect(found.sometimes.map((v) => v.path)).toEqual(["account_kind"]);
});
it("leaves out the advice that the values already meet", () => {
  const advice = (path: string, text: string): Advice => ({ group: "edit", path, use: [], text, version: 1, source: "guide" });
  const keep = (a: Advice) => affects(storage, [a]).length === 1;
  expect(keep(advice("min_tls_version", "no longer accepts `TLS1_0` or `TLS1_1` as a value."))).toBe(false);
  expect(keep(advice("min_tls_version", "no longer accepts `TLS1_2` as a value."))).toBe(true);
  expect(keep(advice("allow_nested_items_to_be_public", "now defaults to `false`."))).toBe(true);
  expect(keep(advice("allow_nested_items_to_be_public", "now defaults to `true`."))).toBe(false);
  expect(keep(advice("queue_properties", "has been removed"))).toBe(false);
  expect(valueOf(storage, "static_website.index_document")?.text).toBe("index.html");
});
it("forgets one instance with a command, because a removed block cannot name it", () => {
  expect(forget(storage).code).toContain("from = module.storage.azurerm_storage_account.this\n");
  expect(forget(get('azurerm_subnet.this["app"]')).code).toBe(`terraform state rm 'azurerm_subnet.this["app"]'`);
});
