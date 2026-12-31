import { describe, expect, it } from "vitest";
import { buildResourceId, cliCommand, parseResourceId, splitInput, terraformFiles } from "./logic";

const SUB = "/subscriptions/00000000-0000-0000-0000-000000000000";
const VNET = `${SUB}/resourceGroups/rg-net/providers/Microsoft.Network/virtualNetworks/vnet-hub`;

describe("parseResourceId", () => {
  it("breaks down a child resource and finds its parent", () => {
    const r = parseResourceId(`${VNET}/subnets/snet-app`);
    expect(r).toMatchObject({
      kind: "resource", type: "Microsoft.Network/virtualNetworks/subnets", name: "snet-app",
      resourceGroup: "rg-net", parentId: VNET, terraformTypes: ["azurerm_subnet"], warnings: [],
    });
  });
  it("recognizes subscriptions, resource groups and management groups", () => {
    expect(parseResourceId(SUB)).toMatchObject({ kind: "subscription", parentId: undefined });
    expect(parseResourceId(`${SUB}/resourceGroups/rg`)).toMatchObject({ kind: "resourceGroup", parentId: SUB });
    expect(parseResourceId("/providers/Microsoft.Management/managementGroups/mg")).toMatchObject({ kind: "managementGroup", name: "mg" });
  });
  it("handles extensions: the parent is the resource they apply to", () => {
    const r = parseResourceId(`${VNET}/providers/Microsoft.Authorization/locks/no-delete`);
    expect(r).toMatchObject({ type: "Microsoft.Authorization/locks", parentId: VNET });
  });
  it("fixes casing and warns", () => {
    const r = parseResourceId(VNET.replace("resourceGroups", "resourcegroups").replace("Microsoft.Network/virtualNetworks", "microsoft.network/virtualnetworks"));
    expect(r.id).toBe(VNET);
    expect(r.warnings).toHaveLength(1);
  });
  it("accepts portal and API URLs", () => {
    expect(parseResourceId(`https://portal.azure.com/#@contoso.com/resource${VNET}/overview`)).toMatchObject({ id: VNET, warnings: [] });
    expect(parseResourceId(`https://portal.azure.com/#@contoso.com/resource${SUB}/resourceGroups/rg/overview`).kind).toBe("resourceGroup");
    expect(parseResourceId(`https://management.azure.com${VNET}?api-version=2024-05-01`).id).toBe(VNET);
  });
  it.each(["vnet-hub", "/subscriptions", `${SUB}/resourceGroups`, `${VNET}/subnets`, `${SUB}//x`, `${SUB}/foo/bar`, `${SUB}/providers/Microsoft.Network`, "https://example.com/x"])(
    "rejects %s", (id) => expect(() => parseResourceId(id)).toThrow());
});

describe("generators", () => {
  const item = (id: string) => { const resource = parseResourceId(id); return { resource, terraformType: resource.terraformTypes[0]! }; };
  it("generates imports without duplicate addresses", () => {
    const code = terraformFiles([item(VNET), item(VNET.replace("rg-net", "rg-2"))], false)[0]!.code;
    expect(code).toContain("azurerm_virtual_network.vnet_hub\n");
    expect(code).toContain("azurerm_virtual_network.vnet_hub_2\n");
  });
  it("uses unique tfvars keys even across types", () => {
    const files = terraformFiles([item(`${SUB}/resourceGroups/app`), item(`${SUB}/resourceGroups/x/providers/Microsoft.KeyVault/vaults/app`)], true);
    expect(files.map((f) => f.name)).toEqual(["imports.tf", "variables.tf", "terraform.tfvars"]);
    expect(files[0]!.code).toContain('var.import_ids["app_2"]');
    expect(files[2]!.code).toContain("app_2 =");
  });
  it("uses scope|name for diagnostic settings", () => {
    expect(terraformFiles([item(`${VNET}/providers/Microsoft.Insights/diagnosticSettings/diag`)], false)[0]!.code).toContain(`"${VNET}|diag"`);
  });
  it("escapes shell quotes", () => {
    expect(cliCommand(parseResourceId(`${SUB}/resourceGroups/a'b`))).toContain("'a'\\''b'");
  });
  it("builds a child resource ID", () => {
    expect(buildResourceId({ subscriptionId: SUB.slice(15), resourceGroup: "rg-net", type: "Microsoft.Network/virtualNetworks/subnets", name: "vnet-hub/snet" })).toBe(`${VNET}/subnets/snet`);
    expect(() => buildResourceId({ subscriptionId: "", resourceGroup: "rg", type: "", name: "" })).toThrow();
  });
  it("cleans up pasted JSON", () => expect(splitInput(`[\n  "${VNET}",\n  "${SUB}"\n]`)).toEqual([VNET, SUB]));
});
